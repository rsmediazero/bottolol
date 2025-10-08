const axios = require("axios");
const logger = require("./logger");
const { v4: uuidv4 } = require("uuid");

let apiToken = null;
let tokenExpiry = 0;                      // --- patch
const TOKEN_TTL_MS = 25 * 60 * 1000;      // --- patch

async function fetchNewToken(userAgent = null) {
  const _0x3c8285 = "https://sapi.dramaboxdb.com/drama-box/ap001/bootstrap?timestamp=" + Date.now();
  const _0x17b702 = { distinctId: "ca024ef37dcd5ee9" };

  const headers = {
    Host: "sapi.dramaboxdb.com",
    Version: "430",
    Cid: "DAUAG1050213",
    "Package-Name": "com.storymatrix.drama",
    Apn: "2",
    "Device-Id": uuidv4(),
    "Android-Id": "ffffffff8315e7318315e73100000007",
    Language: "en",
    "Current-Language": "en",
    P: "43",
    "Content-Type": "application/json; charset=UTF-8",
    "User-Agent": userAgent || "okhttp/4.10.0"
  };

  try {
    logger.info("Fetching new API token...");
    const _0x2053eb = await axios.post(_0x3c8285, _0x17b702, { headers, timeout: 10000 }); // patch
    if (_0x2053eb.data && _0x2053eb.data.data && _0x2053eb.data.data.user && _0x2053eb.data.data.user.token) {
      apiToken = _0x2053eb.data.data.user.token;
      tokenExpiry = Date.now() + TOKEN_TTL_MS;      // patch
      logger.info("Successfully fetched and cached new API token.");
      return apiToken;
    }
    logger.error({ message: "Token not found in bootstrap response", response: _0x2053eb.data });
    throw new Error("Token not found in bootstrap response");
  } catch (_0x5ebd17) {
    logger.error(_0x5ebd17, "Failed to get token");
    throw _0x5ebd17;
  }
}

async function fetchDramaBoxPage(_0x84835b, _0x4d6eb0 = 1, _0x55f678 = 15, userAgent = null) {
  if (!apiToken || Date.now() > tokenExpiry) {      // patch
    await fetchNewToken(userAgent);
  }

  const _0x2000e9 = "https://sapi.dramaboxdb.com/drama-box/chapterv2/batch/load?timestamp=" + Date.now();
  const _0x31b5f1 = {
    boundaryIndex: 0x0,
    comingPlaySectionId: -1,
    index: _0x4d6eb0,
    currencyPlaySource: "ssym_lxjg",
    needEndRecommend: 0x0,
    currencyPlaySourceName: "搜索页面联想结果",
    preLoad: false,
    rid: "",
    pullCid: "",
    loadDirection: 0x0,
    startUpKey: "5559bad4-848e-48fc-b310-07c4d6c10b1d",
    bookId: _0x84835b
  };

  const headers = {
    Host: "sapi.dramaboxdb.com",
    Tn: "Bearer " + apiToken,
    Version: "430",
    Vn: "4.3.0",
    Userid: "279342452",
    Cid: "DRA1000042",
    "Package-Name": "com.storymatrix.drama",
    Apn: "2",
    "Device-Id": uuidv4(),
    "Android-Id": "ffffffff8315e7318315e73100000000",
    Language: "en",
    "Current-Language": "en",
    P: "43",
    Ins: "",
    "Store-Source": "store_google",
    Nchid: "DRA1000042",
    Locale: "en_US",
    Instanceid: "f2fc69d16c816c6b23f9b4621fa62ded",
    "Country-Code": "ID",
    Sn: "bMAGl2/fOPZW7coPOs310+JSNzYY4km6oLLwkmD10C3ERLdq8E1AJtSs8+NUcOeEe8tAvPVXU4Pgnnkvw1ncWOxNDHS5tSrsWqWvcGaHDZ3ml4Fh/FVgCgpHShTBXwOI/NGp0rDLNMyhqftX/tWhdYWlvwK0L26/UHPDgWnr3pJRtf9xfdKKQRU44Ahd1B6By45Aw45y6wF5qhFz2MR2hqlX4tmIEDyp1sk61zroPHIa1tZdYwtthu6CEp50s+iRjjj7aTkKKJNEhE7lm5KDsz49Ks5/fiRR23ANqdwhOBeWAXtWJR0/ctfdaq15udh4n54sAV83S7vscAD/T4Dzwg==",
    "Active-Time": "229973",
    "Content-Type": "application/json; charset=UTF-8",
    "Accept-Encoding": "gzip, deflate, br",
    "User-Agent": userAgent || "okhttp/4.10.0"
  };

  try {
    const _0x5a7c1c = await axios.post(_0x2000e9, _0x31b5f1, { headers, timeout: 10000 }); // patch
    if (_0x5a7c1c.data && _0x5a7c1c.data.status === 2 && _0x5a7c1c.data.message === "接口鉴权不合法") {
      logger.warn("Authentication error detected (status 2). Retries left: " + (_0x55f678 - 1));
      if (_0x55f678 > 0) {
        apiToken = null;
        await new Promise(res => setTimeout(res, 1100)); // patch
        return fetchDramaBoxPage(_0x84835b, _0x4d6eb0, _0x55f678 - 1, userAgent);
      } else {
        throw new Error("Failed to authenticate with API after multiple retries.");
      }
    }
    return _0x5a7c1c.data;
  } catch (_0x14d107) {
    logger.error(_0x14d107, "Failed to fetch page for bookId: " + _0x84835b + ", index: " + _0x4d6eb0);
    if (_0x14d107.response && (_0x14d107.response.status === 401 || _0x14d107.response.status === 403) && _0x55f678 > 0) {
      logger.warn("Auth error (401/403). Retries left: " + (_0x55f678 - 1));
      apiToken = null;
      await new Promise(res => setTimeout(res, 1100)); // patch
      return fetchDramaBoxPage(_0x84835b, _0x4d6eb0, _0x55f678 - 1, userAgent);
    }
    throw _0x14d107;
  }
}

async function fetchAllDramaData(_0x2cfad4, userAgent = null) {
  logger.info("Starting full data fetch for bookId: " + _0x2cfad4);
  const _0x5ae0d = await fetchDramaBoxPage(_0x2cfad4, 1, 15, userAgent);
  if (!_0x5ae0d || !_0x5ae0d.data || !_0x5ae0d.data.chapterList) {
    logger.error({ message: "Invalid initial API response structure", response: _0x5ae0d });
    throw new Error("Failed to fetch initial data.");
  }
  const { chapterCount: _0x47a940 } = _0x5ae0d.data;
  const _0x5ee3e9 = new Map();
  _0x5ae0d.data.chapterList.forEach(_0x63d8a => _0x5ee3e9.set(_0x63d8a.chapterId, _0x63d8a));
  let _0x206f9d = Math.max(...Array.from(_0x5ee3e9.values()).map(_0xeb17cd => _0xeb17cd.chapterIndex));

  while (_0x5ee3e9.size < _0x47a940) {
    const _0x4be70a = _0x206f9d + 1;
    if (_0x4be70a > _0x47a940 + 20) {
      logger.warn("Breaking fetch loop to prevent infinite recursion.");
      break;
    }
    logger.info("Fetching chapter page with index: " + _0x4be70a + " for bookId: " + _0x2cfad4);
    const _0x5b0ccb = await fetchDramaBoxPage(_0x2cfad4, _0x4be70a, 15, userAgent);
    if (_0x5b0ccb && _0x5b0ccb.data && _0x5b0ccb.data.chapterList && _0x5b0ccb.data.chapterList.length > 0) { // patch
      _0x5b0ccb.data.chapterList.forEach(_0x1c5c1b => _0x5ee3e9.set(_0x1c5c1b.chapterId, _0x1c5c1b));
      const _0x1c8ee7 = Math.max(...Array.from(_0x5ee3e9.values()).map(_0x2078a7 => _0x2078a7.chapterIndex));
      if (_0x1c8ee7 === _0x206f9d) {
        logger.warn("No progress in fetching chapters. Breaking loop.");
        break;
      }
      _0x206f9d = _0x1c8ee7;
    } else {
      logger.warn("Fetch at index " + _0x4be70a + " returned no chapter list. Breaking loop.");
      break;
    }
  }

  const _0xc360c = Array.from(_0x5ee3e9.values());
  _0xc360c.sort((_0x58b913, _0x3ef016) => _0x58b913.chapterIndex - _0x3ef016.chapterIndex);
  logger.info("Completed full data fetch for bookId: " + _0x2cfad4 + ". Found " + _0xc360c.length + "/" + _0x47a940 + " chapters.");
  return { ..._0x5ae0d.data, chapterList: _0xc360c };
}

module.exports = { fetchAllDramaData };