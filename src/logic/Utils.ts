import Chroma from "chroma-js";
import { t } from "i18next";

import type { CardProps } from "../components/Card/Card";
import { LOCALSTORAGE_KEYS } from "../constants";
import type { Author, CardItem, ColourScheme, ResetCategory, SchemeIni, Snippet, SortBoxOption } from "../types/marketplace-types";
import { marketplaceStorage } from "./Storage";

/**
 * Get localStorage data (or fallback value), given a key
 * @param key The localStorage key
 * @param fallback Fallback value if the key is not found
 * @returns The data stored in localStorage, or the fallback value if not found
 */
export const getLocalStorageDataFromKey = (key: string, fallback?: unknown) => {
  const data = marketplaceStorage.getItem(key);
  if (data) {
    try {
      // If it's json parse it
      return JSON.parse(data);
    } catch {
      // If it's just a string or something
      return data;
    }
  } else {
    return fallback;
  }
};

/**
 * Check if a GitHub URL matches a blacklist pattern
 * Supports case-insensitive matching and glob patterns:
 * - Exact URL: "https://github.com/user/repo"
 * - All repos from user: "https://github.com/user/{asterisk}"
 * - Specific repo name from any user: "https://github.com/{asterisk}/reponame"
 * @param url The GitHub URL to check
 * @param pattern The blacklist pattern to match against
 * @returns True if the URL matches the pattern
 */
const matchesBlacklistPattern = (url: string, pattern: string): boolean => {
  const normalizedUrl = url.toLowerCase();
  const normalizedPattern = pattern.toLowerCase();

  if (!normalizedPattern.includes("*")) return normalizedUrl === normalizedPattern;

  const regexPattern = normalizedPattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]+");

  return new RegExp(`^${regexPattern}$`).test(normalizedUrl);
};

/**
 * Check if a GitHub URL is blacklisted
 * @param url The GitHub URL to check
 * @param blacklist Array of blacklist patterns
 * @returns True if the URL is blacklisted
 */
export const isBlacklisted = (url: string, blacklist: string[]): boolean => {
  return blacklist.some((pattern) => matchesBlacklistPattern(url, pattern));
};

/**
 * Convert hexadeciaml string to rgb values
 * @param hex 3 or 6 character hex string
 * @returns Array of RGB values
 */
const hexToRGB = (inputHex: string) => {
  const hex =
    inputHex.length === 3
      ? inputHex
          .split("")
          .map((char) => char + char)
          .join("")
      : inputHex;

  if (hex.length !== 6) {
    throw "Only 3- or 6-digit hex colours are allowed.";
  }

  if (hex.match(/[^0-9a-f]/i)) {
    throw "Only hex colours are allowed.";
  }

  const aRgbHex = hex.match(/.{1,2}/g);
  if (aRgbHex?.length !== 3) {
    throw "Could not parse hex colour.";
  }

  const aRgb = [Number.parseInt(aRgbHex[0], 16), Number.parseInt(aRgbHex[1], 16), Number.parseInt(aRgbHex[2], 16)];

  return aRgb;
};

/**
 * Parse INI file into a colour scheme object
 * @param data The INI file string data
 * @returns Object containing the parsed colour schemes
 */
export const parseIni = (data: string): SchemeIni => {
  const regex = {
    section: /^\s*\[\s*([^\]]*)\s*\]\s*$/,
    param: /^\s*([^=]+?)\s*=\s*(.*?)\s*$/,
    comment: /^\s*;.*$/
  };
  const value: SchemeIni = {};
  const lines = data.split(/[\r\n]+/);
  let section: string | null = null;

  for (const line of lines) {
    if (regex.comment.test(line)) {
      continue; // Skip comment lines
    }

    if (regex.param.test(line)) {
      // Check for xrdb
      if (line.includes("xrdb")) {
        continue; // Skip xrdb lines
      }

      const match = line.match(regex.param);
      if (section && match && match.length === 3) {
        const key = match[1].trim();
        const val = match[2].split(";")[0].trim();
        if (!value[section]) {
          value[section] = {};
        }
        value[section][key] = val;
      }
    } else if (regex.section.test(line)) {
      const match = line.match(regex.section);
      if (match) {
        section = match[1];
        value[section] = {};
      }
    }
  }
  return value;
};

/* Pretty much just reverse the above function */
export const unparseIni = (data: SchemeIni) => {
  let output = "";
  for (const key in data) {
    if (Object.hasOwn(data, key)) {
      if (typeof data[key] === "object") {
        output += `[${key}]\n`;
        for (const subKey in data[key]) {
          if (Object.hasOwn(data[key], subKey)) {
            output += `${subKey}=${data[key][subKey]}\n`;
          }
        }
      } else {
        output += `${key}=${data[key]}\n`;
      }
    }
  }
  return output;
};

/**
 * Loop through the snippets and add the contents of the code as a style tag in the DOM
 * @param snippets The snippets to initialize
 */
// TODO: keep this in sync with the extension.js file
export const initializeSnippets = (snippets: Snippet[]) => {
  // Remove any existing marketplace snippets
  const existingSnippets = document.querySelector("style.marketplaceSnippets");
  if (existingSnippets) existingSnippets.remove();

  const style = document.createElement("style");
  const styleContent = snippets.reduce((accum, snippet) => {
    return `${accum}/* ${snippet.title} - ${snippet.description} */\n${snippet.code}\n`;
  }, "");

  style.innerHTML = styleContent;
  style.classList.add("marketplaceSnippets");
  document.body.appendChild(style);
};

export const fileToBase64 = (file: File) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = (error) => {
      reject(error);
    };
  });
};

/**
 * Format an array of authors, given the data from the manifest and the repo owner.
 * @param authors Array of authors
 * @param user The repo owner
 * @returns The authors, with anything missing added
 */
export const processAuthors = (authors: Author[], user: string) => {
  let parsedAuthors: Author[] = [];

  if (authors && authors.length > 0) {
    parsedAuthors = authors.map((author) => ({
      name: author.name,
      url: sanitizeUrl(author.url)
    }));
  } else {
    parsedAuthors.push({
      name: user,
      url: `https://github.com/${user}`
    });
  }

  return parsedAuthors;
};

/**
 * Generate a list of options for the schemes dropdown.
 * @param schemes The schemes object from the theme.
 * @returns Array of options for the schemes dropdown.
 */
export const generateSchemesOptions = (schemes: SchemeIni) => {
  // e.g. [ { key: "red", value: "Red" }, { key: "dark", value: "Dark" } ]
  if (!schemes) return [];
  return Object.keys(schemes).map((schemeName) => ({ key: schemeName, value: schemeName }) as SortBoxOption);
};

/**
 * Generate a list of options for the sort dropdown
 * @param t The string translation function
 * @returns The sort options for the sort dropdown
 */
export const generateSortOptions = (t: (key: string) => string) => {
  // TODO: It would be great if I could disable the options that don't apply for snippets
  // But it looks like that's not supported by the library
  // https://github.com/fraserxu/react-dropdown/pull/176
  // TODO: I could also just remove the options for snippets,
  // but then the sort resets when you switch tabs and it's disruptive

  return [
    { key: "stars", value: t("grid.sort.stars") },
    { key: "newest", value: t("grid.sort.newest") },
    { key: "oldest", value: t("grid.sort.oldest") },
    { key: "lastUpdated", value: t("grid.sort.lastUpdated") },
    { key: "mostStale", value: t("grid.sort.mostStale") },
    { key: "a-z", value: t("grid.sort.aToZ") },
    { key: "z-a", value: t("grid.sort.zToA") }
  ];
};

/**
 * Reset Marketplace localStorage keys
 * @param categories The categories to reset. If none provided, reset everything.
 */
async function removeMarketplaceData(categories: ResetCategory[]) {
  console.debug("Resetting Marketplace");

  const keysToRemove: string[] = [];

  // If no categories provided, reset everything
  if (categories.length === 0) {
    for (const key of marketplaceStorage.keys()) {
      if (key.startsWith("marketplace:")) keysToRemove.push(key);
    }
  }

  // If have categories, reset only those
  for (const category of categories) {
    switch (category) {
      case "extensions":
        // Remove the extensions themselves
        keysToRemove.push(...getLocalStorageDataFromKey(LOCALSTORAGE_KEYS.installedExtensions, []));
        // Remove the list of extension keys
        keysToRemove.push(LOCALSTORAGE_KEYS.installedExtensions);
        break;

      case "snippets":
        keysToRemove.push(...getLocalStorageDataFromKey(LOCALSTORAGE_KEYS.installedSnippets, []));
        keysToRemove.push(LOCALSTORAGE_KEYS.installedSnippets);
        break;

      case "theme":
        keysToRemove.push(...getLocalStorageDataFromKey(LOCALSTORAGE_KEYS.installedThemes, []));
        keysToRemove.push(LOCALSTORAGE_KEYS.installedThemes);
        keysToRemove.push(LOCALSTORAGE_KEYS.themeInstalled);
        break;

      default:
        console.error(`Unknown category: ${category}`);
        break;
    }
  }

  for (const key of new Set(keysToRemove)) {
    await marketplaceStorage.removeItemAsync(key);
    console.debug(`Removed ${key}`);
  }

  console.debug("Marketplace has been reset");
}

export const resetMarketplace = (...categories: ResetCategory[]) => {
  void resetMarketplaceAsync(...categories);
};

export const resetMarketplaceAsync = async (...categories: ResetCategory[]) => {
  await removeMarketplaceData(categories);
  location.reload();
};

export const exportMarketplace = () => {
  // TODO: Export settings, extensions, snippets, themes, colour scheme
  const data = {};

  for (const [key, value] of Object.entries(marketplaceStorage.entries())) {
    if (key.startsWith("marketplace:")) {
      data[key] = value;
    }
  }
  return data as JSON;
};

function isMarketplaceBackupData(data: unknown): data is Record<string, string> {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return false;
  if (Object.getPrototypeOf(data) !== Object.prototype) return false;

  const entries = Object.entries(data);
  if (entries.length === 0) return false;

  return entries.every(([key, value]) => key.startsWith("marketplace:") && typeof value === "string");
}

export const importMarketplace = async (data: unknown) => {
  if (!isMarketplaceBackupData(data)) throw new Error("Invalid Marketplace backup data");

  console.debug("Importing Marketplace");
  // First reset the marketplace
  await removeMarketplaceData([]);
  // Then import the data
  for (const key in data) {
    await marketplaceStorage.setItemAsync(key, data[key]);
    console.debug(`Imported ${key}`);
  }
};

// NOTE: Keep in sync with extension.js
export const injectColourScheme = (scheme: ColourScheme | null) => {
  // Remove any existing marketplace scheme
  const existingMarketplaceSchemeCSS = document.querySelector("style.marketplaceCSS.marketplaceScheme");
  if (existingMarketplaceSchemeCSS) existingMarketplaceSchemeCSS.remove();

  if (scheme) {
    // Add new marketplace scheme
    const schemeTag = document.createElement("style");
    schemeTag.classList.add("marketplaceCSS");
    schemeTag.classList.add("marketplaceScheme");

    let injectStr = ":root {";
    const themeIniKeys = Object.keys(scheme);
    for (const key of themeIniKeys) {
      injectStr += `--spice-${key}: #${scheme[key]};`;
      injectStr += `--spice-rgb-${key}: ${hexToRGB(scheme[key])};`;
    }
    injectStr += "}";
    schemeTag.innerHTML = injectStr;
    document.body.appendChild(schemeTag);
  }
};

/**
 * Update the user.css in the DOM
 * @param userCSS The contents of the new user.css
 */
export const injectUserCSS = (userCSS?: string) => {
  try {
    // Remove any existing Spicetify user.css
    const existingUserThemeCSS = document.querySelector("link[href='user.css']");
    if (existingUserThemeCSS) existingUserThemeCSS.remove();

    // Remove any existing marketplace scheme
    const existingMarketplaceUserCSS = document.querySelector("style.marketplaceCSS.marketplaceUserCSS");
    if (existingMarketplaceUserCSS) existingMarketplaceUserCSS.remove();

    if (userCSS) {
      // Add new marketplace scheme
      const userCssTag = document.createElement("style");
      userCssTag.classList.add("marketplaceCSS");
      userCssTag.classList.add("marketplaceUserCSS");
      userCssTag.innerHTML = userCSS;
      document.body.appendChild(userCssTag);
    } else {
      // Re-add default user.css
      const originalUserThemeCSS = document.createElement("link");
      originalUserThemeCSS.setAttribute("rel", "stylesheet");
      originalUserThemeCSS.setAttribute("href", "user.css");
      originalUserThemeCSS.classList.add("userCSS");
      document.body.appendChild(originalUserThemeCSS);
    }
  } catch (error) {
    console.warn(error);
  }
};

// I guess this is okay to not have an end condition on the interval
// because if they turn the setting on or off,
// closing the settings modal will reload the page
export const initColorShiftLoop = (schemes: SchemeIni) => {
  let i = 0;
  const NUM_SCHEMES = Object.keys(schemes).length;
  setInterval(() => {
    // Resets to zero when passes the last scheme
    i = i % NUM_SCHEMES;
    injectColourScheme(Object.values(schemes)[i]);
    i++;
  }, 60 * 1000);
};

export const getColorFromUri = async (uri: string): Promise<string | undefined> => {
  const storedVibrancy = getLocalStorageDataFromKey(LOCALSTORAGE_KEYS.albumArtBasedColorVibrancy, "PROMINENT");
  // Convert camelCase settings values to Spicetify's UPPER_SNAKE_CASE keys.
  const vibrancy = (typeof storedVibrancy === "string" ? storedVibrancy : "PROMINENT").replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase();

  try {
    const colorOptions = await Spicetify.colorExtractor(uri);
    const color = colorOptions?.[vibrancy];
    if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) {
      console.error(`No album-art color returned for Spotify URI "${uri}"`);
      return undefined;
    }
    return color.substring(1);
  } catch (error) {
    console.error(`Failed to extract album-art color for Spotify URI "${uri}"`, error);
    return undefined;
  }
};

export const generateColorPalette = async (mainColor: string, numColors: number) => {
  const mode = getLocalStorageDataFromKey(LOCALSTORAGE_KEYS.albumArtBasedColorMode);
  // Add a hyphen before any uppercase characters
  const modeStr = mode.replace(/([A-Z])/g, "-$1").toLowerCase();
  //fetch `https://www.thecolorapi.com/scheme?hex=${mainColor}&mode=${modeStr}&count=${numColors}`
  const palette = await fetch(`https://www.thecolorapi.com/scheme?hex=${mainColor}&mode=${modeStr}&count=${numColors}`).then((response) =>
    response.json()
  );
  // create an array of the hex values for the colors while also removing the #
  const colorArray = palette.colors.map((color) => color.hex.value.substring(1));
  return colorArray;
};

async function waitForPlayerItem(): Promise<Spicetify.PlayerTrack | undefined> {
  return new Promise((resolve) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const interval = setInterval(() => {
      const item = Spicetify.Player.data?.item;
      if (item?.uri) {
        clearInterval(interval);
        if (timeout !== undefined) clearTimeout(timeout);
        resolve(item);
      }
    }, 50);
    timeout = setTimeout(() => {
      clearInterval(interval);
      resolve(undefined);
    }, 10_000);
  });
}

const ensureContrast = (fgHex: string, bgHexes: string[], minRatio: number): string => {
  const minContrast = (fg: string | Chroma.Color) => Math.min(...bgHexes.map((bg) => Chroma.contrast(fg, bg)));

  if (minContrast(fgHex) >= minRatio) {
    return fgHex.replace(/^#/, "");
  }
  const whiteContrast = minContrast("ffffff");
  const blackContrast = minContrast("000000");
  const preferLight = whiteContrast >= blackContrast;
  let bestHex = preferLight ? "ffffff" : "000000";
  let bestScore = Math.max(whiteContrast, blackContrast);

  if (bestScore >= minRatio) {
    let adjusted = Chroma(fgHex);
    for (let i = 0; i < 12; i++) {
      adjusted = preferLight ? adjusted.brighten(0.4) : adjusted.darken(0.4);
      const candidateHex = adjusted.hex().substring(1);
      if (minContrast(candidateHex) >= minRatio) {
        return candidateHex;
      }
    }
    return bestHex;
  }

  const startDark = Chroma(fgHex).luminance() < 0.5;
  for (let step = 1; step < 255; step++) {
    const channel = startDark ? step : 255 - step;
    const candidate = Chroma.rgb(channel, channel, channel);
    const score = minContrast(candidate);
    if (score >= minRatio) {
      return candidate.hex().substring(1);
    }
    if (score > bestScore) {
      bestScore = score;
      bestHex = candidate.hex().substring(1);
    }
  }
  return bestHex;
};

export const initAlbumArtBasedColor = (scheme: ColourScheme) => {
  // Add a listener for the album art changing
  // and update the color scheme accordingly
  Spicetify.Player.addEventListener("songchange", async () => {
    await sleep(1000);
    let item: Spicetify.PlayerTrack | undefined = Spicetify.Player.data?.item;

    if (!item?.uri) {
      item = await waitForPlayerItem();
    }

    if (!item?.uri || item.isLocal) return;

    const numColors = new Set(Object.values(scheme)).size;
    const mainColor = await getColorFromUri(item.uri);
    if (!mainColor) return;

    const newColors = await generateColorPalette(mainColor, numColors);
    /*  Find which keys share the same value in the current scheme, create a new scheme that has the value as the key and all the keys in the old scheme as the value
      i.e.
      { "color1": "#000000", "color2": "#000000", "color3": "#FFFFFF" } ->
      { "#000000": ["color1", "color2"], "#FFFFFF": ["color3"]}
      */
    let colorMap = new Map();
    for (const [key, value] of Object.entries(scheme)) {
      if (colorMap.has(value)) {
        colorMap.get(value).push(key);
      } else {
        colorMap.set(value, [key]);
      }
    }
    // Order the color map by how similar the colors are to each other
    const orderedColorMap = new Map(
      [...colorMap.entries()].sort((a, b) => {
        const aColor = Chroma(a[0]);
        const bColor = Chroma(b[0]);
        return aColor.get("lab.l") - bColor.get("lab.l");
      })
    );
    colorMap = orderedColorMap;
    // Sort fetched palette in the same lightness order (dark -> light) as orderedColorMap
    const sortedNewColors = [...newColors].sort((a, b) => Chroma(a).get("lab.l") - Chroma(b).get("lab.l"));
    // replace the keys in the color map with the new colors
    const newScheme: Record<string, string> = {};
    for (const [, value] of colorMap.entries()) {
      const newColor = sortedNewColors.shift();
      if (newColor) {
        for (const key of value) {
          newScheme[key] = newColor;
        }
      }
    }

    const textSurfaces = [newScheme.main, newScheme.player, newScheme.card].filter(Boolean);
    const bgHex = textSurfaces[0];
    if (bgHex) {
      if (newScheme.text) {
        newScheme.text = ensureContrast(newScheme.text, textSurfaces, 4.5);
      }
      if (newScheme.subtext) {
        newScheme.subtext = ensureContrast(newScheme.subtext, textSurfaces, 3.0);
      }
      if (newScheme.button) {
        newScheme.button = ensureContrast(newScheme.button, textSurfaces, 3.0);
      }
      if (newScheme["button-disabled"] && newScheme.button) {
        let disabledMix = 0.35;
        let disabledBg = Chroma.mix(bgHex, newScheme.button, disabledMix).hex().substring(1);
        if (newScheme.text) {
          let bestBg = disabledBg;
          let bestContrast = Chroma.contrast(newScheme.text, disabledBg);
          while (bestContrast < 4.5 && disabledMix > 0) {
            disabledMix = Math.max(0, +(disabledMix - 0.05).toFixed(2));
            const candidateBg = Chroma.mix(bgHex, newScheme.button, disabledMix).hex().substring(1);
            const contrast = Chroma.contrast(newScheme.text, candidateBg);
            if (contrast > bestContrast) {
              bestContrast = contrast;
              bestBg = candidateBg;
            }
          }
          disabledBg = bestBg;
        }
        newScheme["button-disabled"] = disabledBg;
      }
    }
    injectColourScheme(newScheme as ColourScheme);
  });
};

export const parseCSS = async (themeData: CardItem, defaultTld?: string) => {
  if (!themeData.cssURL) throw new Error("No CSS URL provided");

  const tld = defaultTld || (await getAvailableTLD());

  const userCssUrl = isGithubRawUrl(themeData.cssURL)
    ? // TODO: this should probably be the URL stored in localstorage actually (i.e. put this url in localstorage)
      `https://cdn.jsdelivr.${tld}/gh/${themeData.user}/${themeData.repo}@${themeData.branch}/${themeData.manifest.usercss}`
    : themeData.cssURL;
  // TODO: Make this more versatile
  const assetsUrl = userCssUrl.replace("/user.css", "/assets/");

  console.debug("Parsing CSS: ", userCssUrl);
  const response = await fetch(`${userCssUrl}?time=${Date.now()}`);
  if (!response.ok) throw new Error(`Failed to fetch theme CSS (HTTP ${response.status})`);
  let css = await response.text();
  // console.log("Parsed CSS: ", css);

  const urls = css.matchAll(/url\(['|"](?<path>.+?)['|"]\)/gm) || [];

  for (const match of urls) {
    const url = match?.groups?.path;
    if (!url) continue;

    // console.log(url);
    // If it's a relative URL, transform it to HTTP URL
    if (!url.startsWith("http") && !url.startsWith("data")) {
      const newUrl = assetsUrl + url.replace(/\.\//g, "");
      css = css.replace(url, newUrl);
    }
  }

  // console.log("New CSS: ", css);

  return css;
};

export const isGithubRawUrl = (url: string) => {
  const parsedUrl = new URL(url);

  return parsedUrl.host === "raw.githubusercontent.com";
};

/**
 * Get user, repo, and branch from a GitHub raw URL
 * @param url Github Raw URL
 * @returns { { user: string, repo: string, branch: string, filePath: string } }
 */
export const getParamsFromGithubRaw = (url: string) => {
  const regex_result = url.match(/https:\/\/raw\.githubusercontent\.com\/(?<user>[^/]+)\/(?<repo>[^/]+)\/(?<branch>[^/]+)\/(?<filePath>.+$)/);
  // e.g. https://raw.githubusercontent.com/spicetify/spicetify-extensions/main/featureshuffle/featureshuffle.js

  const obj = {
    user: regex_result ? regex_result.groups?.user : null,
    repo: regex_result ? regex_result.groups?.repo : null,
    branch: regex_result ? regex_result.groups?.branch : null,
    filePath: regex_result ? regex_result.groups?.filePath : null
  };

  return obj;
};

/**
 * Write to sessionStorage, which Marketplace only uses as a cache.
 * Once it's full, setItem throws QuotaExceededError; that should cost a refetch
 * later, not break whatever is loading now.
 */
export function cacheInSessionStorage(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch (error) {
    console.warn(`Could not cache ${key} in sessionStorage`, error);
  }
}

export function addToSessionStorage(items, key?) {
  if (!items) return;
  for (const item of items) {
    const itemKey = key || `${item.user}-${item.repo}`;

    // If the key already exists, it will append to it instead of overwriting it
    const existing = window.sessionStorage.getItem(itemKey);
    const parsed = existing ? JSON.parse(existing) : [];
    parsed.push(item);
    cacheInSessionStorage(itemKey, JSON.stringify(parsed));
  }
}
export function getInvalidCSS(): string[] {
  const unparsedCSS = document.querySelector("body > style.marketplaceCSS.marketplaceUserCSS");
  const classNameList = unparsedCSS?.innerHTML;
  const regex = /.-?[_a-zA-Z]+[_a-zA-Z0-9-]*\s*{/g;
  if (!classNameList) return ["Error: Class name list not found; please create an issue"];
  const matches = classNameList.matchAll(regex);
  const invalidCssClassName: string[] = [];
  for (const match of matches) {
    // Check if match is the same class name as an html element
    const className = match[0].replace(/{/g, "").trim();
    const classesArr = className.split(" ");
    let element: HTMLCollectionOf<Element> | Element | null;
    for (let i = 0; i < classesArr.length; i++) {
      try {
        element = document.querySelector(`${classesArr[i]}`);
      } catch {
        element = document.getElementsByClassName(`${className}`);
      }
      if (!element) {
        invalidCssClassName.push(className);
      }
    }
  }
  return invalidCssClassName;
}

export async function getMarkdownHTML(markdown: string, user: string, repo: string) {
  try {
    const postBody = {
      text: markdown,
      context: `${user}/${repo}`,
      mode: "gfm"
    };

    const response = await fetch("https://api.github.com/markdown", {
      method: "POST",
      body: JSON.stringify(postBody)
    });
    if (!response.ok) throw Spicetify.showNotification(t("notifications.markdownParsingError", { status: response.status }), true);

    const html = await response.text();

    return html;
  } catch {
    return null;
  }
}

// This function is used to sleep for a certain amount of time
export function sleep(ms: number | undefined) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Once `shouldStop` returns true no new calls start, and their result slots stay empty
export async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>, shouldStop?: () => boolean) {
  const results = Array.from<R | undefined>({ length: items.length });
  let nextIndex = 0;

  const runNext = async () => {
    while (nextIndex < items.length && !shouldStop?.()) {
      const index = nextIndex++;
      results[index] = await fn(items[index]);
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runNext));
  return results;
}

export function generateKey(props: CardProps) {
  const prefix = props.type === "snippet" ? "snippet:" : `${props.item.user}/${props.item.repo}/`;

  let cardId: string;
  switch (props.type) {
    case "snippet":
      cardId = props.item.title.replaceAll(" ", "-");
      break;
    case "theme":
      cardId = props.item.manifest?.usercss || "";
      break;
    case "extension":
      cardId = props.item.manifest?.main || "";
      break;
    case "app":
      cardId = props.item.manifest?.name?.replaceAll(" ", "-") || "";
      break;
  }

  return `marketplace:installed:${prefix}${cardId}`;
}

export const sanitizeUrl = (url: string) => {
  const u = decodeURI(url).trim().toLowerCase();
  if (u.startsWith("javascript:") || u.startsWith("data:") || u.startsWith("vbscript:")) return "about:blank";
  return url;
};

export const addExtensionToSpicetifyConfig = (main?: string) => {
  if (!main) return;

  const name = main.split("/").pop();
  if (name && Spicetify.Config.extensions.indexOf(name) === -1) {
    Spicetify.Config.extensions.push(name);
  }
};

/**
 * Compare two card items/snippets by name.
 * This will use `title` for snippets and `manifest.name` for everything else.
 */
const compareNames = (a: CardItem | Snippet, b: CardItem | Snippet) => {
  // Snippets have a title, but no manifest
  const aName = a.title || a?.manifest?.name || "";
  const bName = b.title || b?.manifest?.name || "";
  return aName.localeCompare(bName);
};

/**
 * Compare two card items/snippets by created.
 * This is skipped for snippets, since they don't have a created property.
 */
const compareCreated = (a: CardItem | Snippet, b: CardItem | Snippet) => {
  // Abort compare if items are missing created
  if (a.created === undefined || b.created === undefined) return 0;

  const aDate = new Date(a.created);
  const bDate = new Date(b.created);
  return bDate.getTime() - aDate.getTime();
};

/**
 * Compare two card items/snippets by lastUpdated.
 * This is skipped for snippets, since they don't have a lastUpdated property.
 */
const compareUpdated = (a: CardItem | Snippet, b: CardItem | Snippet) => {
  // Abort compare if items are missing lastUpdated
  if (a.lastUpdated === undefined || b.lastUpdated === undefined) return 0;

  const aDate = new Date(a.lastUpdated);
  const bDate = new Date(b.lastUpdated);
  return bDate.getTime() - aDate.getTime();
};

export const sortCardItems = (cardItems: CardItem[] | Snippet[], sortMode: string) => {
  switch (sortMode) {
    case "a-z":
      cardItems.sort((a, b) => compareNames(a, b));
      break;
    case "z-a":
      cardItems.sort((a, b) => compareNames(b, a));
      break;
    case "newest":
      cardItems.sort((a, b) => compareCreated(a, b));
      break;
    case "oldest":
      cardItems.sort((a, b) => compareCreated(b, a));
      break;
    case "lastUpdated":
      cardItems.sort((a, b) => compareUpdated(a, b));
      break;
    case "mostStale":
      cardItems.sort((a, b) => compareUpdated(b, a));
      break;
    default:
      cardItems.sort((a, b) => b.stars - a.stars);
      break;
  }
};

/**
 * Sort already-rendered cards by the item each one wraps.
 *
 * Remote tabs are fetched a page at a time. Sorting each page on its own and
 * appending it leaves the list globally unsorted, so an item on page 2 can
 * never rise above the items on page 1 however new or popular it is. Sorting
 * the accumulated cards instead keeps the whole list in order.
 */
export const sortCardElements = <T extends { props: { item: CardItem | Snippet } }>(cards: T[], sortMode: string) => {
  const items = cards.map((card) => card.props.item);
  sortCardItems(items as CardItem[], sortMode);

  const sortedIndex = new Map(items.map((item, index) => [item, index]));
  cards.sort((a, b) => (sortedIndex.get(a.props.item) ?? 0) - (sortedIndex.get(b.props.item) ?? 0));
};

// Make a ping to the jsdelivr CDN to check if the user has an internet connection
export async function getAvailableTLD() {
  const tlds = ["net", "xyz"];

  for (const tld of tlds) {
    try {
      const response = await fetch(`https://cdn.jsdelivr.${tld}`, {
        redirect: "manual",
        cache: "no-cache"
      });
      if (response.type === "opaqueredirect") return tld;
    } catch (err) {
      console.error(err);
    }
  }
}
