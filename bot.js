const { Telegraf, Markup } = require('telegraf');
const { fetchAllDramaData } = require('./dramabox-api.obfuscated.js');
const logger = require('./logger.js');

const token = process.env.TELEGRAM_BOT_TOKEN;
const bot = new Telegraf(token);

const apiCache = new Map();
const userSessions = new Map();
const PAGE_SIZE = 10;
const LINKS_PER_MESSAGE = 20;

// Helper function to create the paginated keyboard
function createChapterKeyboard(chapterList, bid, page = 0) {
    try {
        const start = page * PAGE_SIZE;
        const end = start + PAGE_SIZE;
        const pageChapters = chapterList.slice(start, end);

        const buttons = pageChapters.map(chapter =>
            Markup.button.callback(chapter.chapterName, `c:${chapter.chapterId}:${bid}`)
        );

        const navigationButtons = [];
        if (start > 0) {
            navigationButtons.push(Markup.button.callback('⬅️ Previous', `p:${page - 1}:${bid}`));
        }
        if (end < chapterList.length) {
            navigationButtons.push(Markup.button.callback('Next ➡️', `p:${page + 1}:${bid}`));
        }

        const chapterRows = [];
        for (let i = 0; i < buttons.length; i += 2) {
            chapterRows.push(buttons.slice(i, i + 2));
        }

        // Tambahkan tombol untuk mendapatkan semua link dengan segmentasi
        const linkSegments = createLinkSegmentsButtons(chapterList.length, bid);
        
        const keyboardRows = [
            ...chapterRows,
            navigationButtons.length > 0 ? navigationButtons : []
        ];

        // Tambahkan segment buttons jika ada
        if (linkSegments.length > 0) {
            linkSegments.forEach(segment => {
                keyboardRows.push(segment);
            });
        }

        return Markup.inlineKeyboard(keyboardRows.filter(row => row.length > 0));
    } catch (error) {
        logger.error('Error in createChapterKeyboard:', error);
        return Markup.inlineKeyboard([]);
    }
}

// Fungsi untuk membuat tombol segmentasi link
function createLinkSegmentsButtons(totalEpisodes, bid) {
    try {
        const segments = Math.ceil(totalEpisodes / LINKS_PER_MESSAGE);
        const buttons = [];
        
        if (segments <= 1) {
            buttons.push([Markup.button.callback('📥 Dapatkan Semua Link Download', `getlinks:${bid}:0`)]);
        } else {
            for (let i = 0; i < segments; i++) {
                const start = i * LINKS_PER_MESSAGE + 1;
                const end = Math.min((i + 1) * LINKS_PER_MESSAGE, totalEpisodes);
                buttons.push([
                    Markup.button.callback(
                        `📥 Link Eps ${start}-${end}`, 
                        `getlinks:${bid}:${i}`
                    )
                ]);
            }
            
            if (segments <= 5) {
                buttons.push([Markup.button.callback('📥 Semua Link Sekaligus', `getalllinks:${bid}`)]);
            }
        }
        
        return buttons;
    } catch (error) {
        logger.error('Error in createLinkSegmentsButtons:', error);
        return [];
    }
}

bot.start((ctx) => {
    try {
        logger.info(`Received /start command from ${ctx.from.username}`);
        userSessions.set(ctx.chat.id, { videosSent: 0 });
        ctx.reply("🎬 Selamat datang di DramaBox Streaming Bot! Hanya kirim URL saja...");
    } catch (error) {
        logger.error('Error in start command:', error);
        ctx.reply('Maaf, terjadi kesalahan. Silakan coba lagi.');
    }
});

// Menambahkan command /link untuk mengambil link download
bot.command('link', (ctx) => {
    try {
        const args = ctx.message.text.split(' ');
        if (args.length < 2) {
            return ctx.reply('❌ Format salah. Gunakan: /link [URL DramaBox]');
        }
        
        const text = args[1];
        if (text.includes('https://app.dramaocean.com/db_land_page/')) {
            ctx.message.text = text;
            return onTextHandler(ctx);
        } else {
            return ctx.reply('❌ URL tidak valid. Pastikan URL dari DramaBox.');
        }
    } catch (error) {
        logger.error('Error in link command:', error);
        ctx.reply('Maaf, terjadi kesalahan. Silakan coba lagi.');
    }
});

// Handler untuk text
bot.on('text', async (ctx) => {
    try {
        const text = ctx.message.text;

        if (text.includes('https://app.dramaocean.com/db_land_page/')) {
            return onTextHandler(ctx);
        } else if (text.startsWith('/')) {
            return;
        } else {
            ctx.reply('Kirim URL DramaBox untuk memulai atau gunakan /link [URL] untuk mendapatkan link download.');
        }
    } catch (error) {
        logger.error('Error in text handler:', error);
        ctx.reply('Maaf, terjadi kesalahan. Silakan coba lagi.');
    }
});

// Handler khusus untuk URL
async function onTextHandler(ctx) {
    try {
        const text = ctx.message.text;
        logger.info(`Received a DramaBox link from ${ctx.from.username}: ${text}`);
        
        const url = new URL(text);
        const bid = url.searchParams.get('bid');

        if (!bid) {
            logger.warn(`Invalid DramaBox URL from ${ctx.from.username}: ${text}`);
            return ctx.reply('Invalid DramaBox URL. Please provide a valid URL.');
        }

        const loadingMsg = await ctx.reply('🔍 Fetching all episodes, please wait...');
        const fullData = await fetchAllDramaData(bid);
        
        if (!fullData || !fullData.chapterList) {
            logger.error('Invalid API response on initial fetch.');
            await ctx.deleteMessage(loadingMsg.message_id);
            return ctx.reply('Failed to process API response. Please try again.');
        }

        const { bookName, bookCover, introduction, playCount, chapterList, chapterCount } = fullData;

        apiCache.set(bid, chapterList);
        logger.info(`Cached ${chapterList.length} chapters for bookId: ${bid}`);
        
        await ctx.deleteMessage(loadingMsg.message_id);

        const caption = `🎬 ${bookName}\n📺 Total Episode: ${chapterCount}\n👁️ Total Tayangan: ${playCount} penayangan\n\n${introduction}`;
        const keyboard = createChapterKeyboard(chapterList, bid, 0);

        await ctx.replyWithPhoto(bookCover, {
            caption: caption,
            parse_mode: 'Markdown',
            ...keyboard
        });
        logger.info(`Sent paginated video details to ${ctx.from.username} for bookId: ${bid}`);

    } catch (error) {
        logger.error('Error in onTextHandler:', error);
        ctx.reply('Maaf, terjadi kesalahan saat memproses URL. Pastikan URL valid dan coba lagi.');
    }
}

bot.on('callback_query', async (ctx) => {
    try {
        const chatId = ctx.chat.id;
        const messageId = ctx.callbackQuery.message.message_id;
        const rawData = ctx.callbackQuery.data;
        logger.info(`Received callback query from ${ctx.from.username}: ${rawData}`);

        const [type, ...args] = rawData.split(':');
        
        // Handle permintaan segment link download
        if (type === 'getlinks') {
            const [bid, segmentIndex] = args;
            const chapterList = apiCache.get(bid);
            
            if (!chapterList) {
                return ctx.answerCbQuery('Data tidak ditemukan. Silakan kirim URL lagi.', { show_alert: true });
            }
            
            await ctx.answerCbQuery('Mengumpulkan link, mohon tunggu...');
            
            const startIndex = parseInt(segmentIndex) * LINKS_PER_MESSAGE;
            const endIndex = Math.min(startIndex + LINKS_PER_MESSAGE, chapterList.length);
            const segmentChapters = chapterList.slice(startIndex, endIndex);
            
            let linksMessage = `📥 Link Download untuk Episode ${startIndex + 1}-${endIndex}:\n\n`;
            
            for (let i = 0; i < segmentChapters.length; i++) {
                const chapter = segmentChapters[i];
                if (!chapter.cdnList || chapter.cdnList.length === 0) continue;
                
                const nakaCdn = chapter.cdnList.find(cdn => cdn.cdnDomain === "nakavideo.dramaboxdb.com");
                const cdnToUse = nakaCdn || chapter.cdnList[0];
                
                if (cdnToUse && cdnToUse.videoPathList && cdnToUse.videoPathList.length > 0) {
                    const highestQuality = cdnToUse.videoPathList.reduce((prev, current) => 
                        (prev.quality > current.quality) ? prev : current
                    );
                    
                    linksMessage += `${startIndex + i + 1}. ${chapter.chapterName} (${highestQuality.quality}p):\n${highestQuality.videoPath}\n\n`;
                }
            }
            
            // Tambahkan navigasi antara segment
            const totalSegments = Math.ceil(chapterList.length / LINKS_PER_MESSAGE);
            const navigationButtons = [];
            
            if (parseInt(segmentIndex) > 0) {
                navigationButtons.push(Markup.button.callback('⬅️ Segment Sebelumnya', `getlinks:${bid}:${parseInt(segmentIndex) - 1}`));
            }
            if (parseInt(segmentIndex) < totalSegments - 1) {
                navigationButtons.push(Markup.button.callback('Segment Selanjutnya ➡️', `getlinks:${bid}:${parseInt(segmentIndex) + 1}`));
            }
            
            if (navigationButtons.length > 0) {
                const keyboard = Markup.inlineKeyboard([navigationButtons]);
                await ctx.reply(linksMessage, keyboard);
            } else {
                await ctx.reply(linksMessage);
            }
            
            return;
        }
        
        // Handle permintaan semua link sekaligus
        if (type === 'getalllinks') {
            const bid = args[0];
            const chapterList = apiCache.get(bid);
            
            if (!chapterList) {
                return ctx.answerCbQuery('Data tidak ditemukan. Silakan kirim URL lagi.', { show_alert: true });
            }
            
            await ctx.answerCbQuery('Mengumpulkan semua link, mohon tunggu...');
            
            for (let i = 0; i < chapterList.length; i += LINKS_PER_MESSAGE) {
                const segmentChapters = chapterList.slice(i, i + LINKS_PER_MESSAGE);
                let linksMessage = `📥 Link Download untuk Episode ${i + 1}-${i + segmentChapters.length}:\n\n`;
                
                for (let j = 0; j < segmentChapters.length; j++) {
                    const chapter = segmentChapters[j];
                    if (!chapter.cdnList || chapter.cdnList.length === 0) continue;
                    
                    const nakaCdn = chapter.cdnList.find(cdn => cdn.cdnDomain === "nakavideo.dramaboxdb.com");
                    const cdnToUse = nakaCdn || chapter.cdnList[0];
                    
                    if (cdnToUse && cdnToUse.videoPathList && cdnToUse.videoPathList.length > 0) {
                        const highestQuality = cdnToUse.videoPathList.reduce((prev, current) => 
                            (prev.quality > current.quality) ? prev : current
                        );
                        
                        linksMessage += `${i + j + 1}. ${chapter.chapterName} (${highestQuality.quality}p):\n${highestQuality.videoPath}\n\n`;
                    }
                    
                    if (linksMessage.length > 3500) {
                        await ctx.reply(linksMessage);
                        linksMessage = `📥 Lanjutan Link Download:\n\n`;
                    }
                }
                
                if (linksMessage.length > 50) {
                    await ctx.reply(linksMessage);
                }
                
                if (i + LINKS_PER_MESSAGE < chapterList.length) {
                    await new Promise(resolve => setTimeout(resolve, 500));
                }
            }
            
            return;
        }
        
        let bid, chapterId, quality, page;

        const chapterList = apiCache.get(args[args.length - 1]);
        if (!chapterList) {
            return ctx.answerCbQuery('Session expired. Please send the DramaBox link again.', { show_alert: true });
        }

        if (type === 'p') {
            [page, bid] = args;
            const keyboard = createChapterKeyboard(chapterList, bid, parseInt(page, 10));
            await ctx.editMessageReplyMarkup(keyboard.reply_markup);
            return ctx.answerCbQuery();
        }

        const chapter = chapterList.find(c => c.chapterId === args[0]);
        if (!chapter) {
            return ctx.answerCbQuery('Chapter not found. Please try again.', { show_alert: true });
        }

        if (type === 'c') {
            [chapterId, bid] = args;
            if (!chapter.cdnList || chapter.cdnList.length === 0) {
                return ctx.answerCbQuery('Tidak ada video tersedia untuk episode ini.', { show_alert: true });
            }

            const nakaCdn = chapter.cdnList.find(cdn => cdn.cdnDomain === "nakavideo.dramaboxdb.com");
            const cdnToUse = nakaCdn || chapter.cdnList[0];

            if (!cdnToUse.videoPathList || cdnToUse.videoPathList.length === 0) {
                return ctx.answerCbQuery('Tidak ada video quality tersedia.', { show_alert: true });
            }

            const qualityButtons = cdnToUse.videoPathList.map(video =>
                Markup.button.callback(`${video.quality}p`, `q:${chapter.chapterId}:${video.quality}:${bid}`)
            );

            const downloadLinkButton = Markup.button.callback('📥 Dapatkan Link Download', `getlink:${chapter.chapterId}:${bid}`);
            qualityButtons.push(downloadLinkButton);

            const keyboard = Markup.inlineKeyboard(qualityButtons, { columns: 3 });
            await ctx.editMessageCaption(chatId, messageId, undefined, `Pilih kualitas untuk ${chapter.chapterName}`, keyboard);
        
        } else if (type === 'q') {
            [chapterId, quality, bid] = args;
            const nakaCdn = chapter.cdnList.find(cdn => cdn.cdnDomain === "nakavideo.dramaboxdb.com");
            const cdnToUse = nakaCdn || chapter.cdnList[0];

            const video = cdnToUse.videoPathList.find(v => v.quality == quality);
            if (!video) {
                return ctx.answerCbQuery('Video quality not found.', { show_alert: true });
            }

            await ctx.deleteMessage(messageId).catch(() => {});
            const loadingMessage = await ctx.reply(`🔄 Mengambil ${chapter.chapterName}...`);
            
            const currentChapterIndex = chapterList.findIndex(c => c.chapterId === chapterId);
            const prevChapter = (currentChapterIndex > 0) ? chapterList[currentChapterIndex - 1] : null;
            const nextChapter = (currentChapterIndex < chapterList.length - 1) ? chapterList[currentChapterIndex + 1] : null;

            const navigationButtons = [];
            if (prevChapter) {
                navigationButtons.push(Markup.button.callback(`⬅️ Previous`, `c:${prevChapter.chapterId}:${bid}`));
            }
            if (nextChapter) {
                navigationButtons.push(Markup.button.callback(`Next ➡️`, `c:${nextChapter.chapterId}:${bid}`));
            }

            navigationButtons.push(Markup.button.callback('📥 Dapatkan Link', `getlink:${chapterId}:${bid}:${quality}`));

            const replyMarkup = Markup.inlineKeyboard([navigationButtons]);

            await ctx.replyWithVideo(video.videoPath, {
                caption: `🎬 *${chapter.chapterName}*`,
                parse_mode: 'Markdown',
                ...replyMarkup
            });
            
            await ctx.deleteMessage(loadingMessage.message_id).catch(() => {});

            // Promotional message logic
            let session = userSessions.get(chatId) || { videosSent: 0 };
            session.videosSent++;
            userSessions.set(chatId, session);

            if (session.videosSent % 3 === 0) {
                await ctx.reply(`📡 ✅ Episode berhasil dikirim.\nInfo update: t.me/onesecvip`);
            }
        
        } else if (type === 'getlink') {
            const [chapterId, bid, quality] = args;
            const chapter = chapterList.find(c => c.chapterId === chapterId);
            
            if (!chapter) {
                return ctx.answerCbQuery('Episode tidak ditemukan.', { show_alert: true });
            }
            
            const nakaCdn = chapter.cdnList.find(cdn => cdn.cdnDomain === "nakavideo.dramaboxdb.com");
            const cdnToUse = nakaCdn || chapter.cdnList[0];
            
            let video;
            if (quality) {
                video = cdnToUse.videoPathList.find(v => v.quality == quality);
            } else {
                video = cdnToUse.videoPathList.reduce((prev, current) => 
                    (prev.quality > current.quality) ? prev : current
                );
            }
            
            if (video) {
                await ctx.answerCbQuery();
                await ctx.reply(`📥 Link Download untuk ${chapter.chapterName} (${video.quality}p):\n${video.videoPath}`);
            } else {
                await ctx.answerCbQuery('Kualitas video tidak ditemukan.', { show_alert: true });
            }
        }

    } catch (error) {
        logger.error('Error in callback query:', error);
        ctx.answerCbQuery('Terjadi kesalahan. Silakan coba lagi.', { show_alert: true });
    }
});

// Error handling global
bot.catch((err, ctx) => {
    logger.error('Global error caught:', err);
    ctx.reply('Maaf, terjadi kesalahan sistem. Silakan coba lagi nanti.');
});

module.exports = bot;