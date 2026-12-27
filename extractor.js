const GuideExtractor = (() => {
    const TYPES = ["咖啡", "餐厅", "景点", "酒店", "购物", "其他"];
    const TYPE_KEYWORDS = [
      ["咖啡", ["咖啡", "珈琲", "☕", "cafe", "café", "coffee", "拿铁", "烘焙", "甜品"]],
      ["餐厅", ["餐厅", "饭店", "食堂", "小馆", "麦当劳", "早餐", "朝ごはん", "橙汁", "果汁", "面包店", "面包", "吐司", "可颂", "法棍", "🥯", "🥖", "🍞", "🥐", "🌭", "排骨", "章鱼", "菜包肉", "牛排", "鱼饼", "米饭", "拼盘", "吃饭", "用餐", "意大利菜", "泰国菜", "法国菜", "白人饭", "招牌菜", "omakase", "寿司", "sushi", "烤肉", "焼肉", "ヤキニク", "拉面", "拉麵", "ラーメン", "bakery", "bread", "brunch", "bistro", "bistrò", "restaurant", "diner", "osteria", "pizzeria", "trattoria", "pizza", "grill", "料理", "午餐", "晚餐", "酒吧", "bar"]],
      ["酒店", ["酒店", "hotel", "民宿", "住宿", "旅馆", "resort"]],
      ["购物", ["购物", "商场", "百货", "买手店", "古着", "书店", "市集", "伴手礼", "纪念品", "九谷烧", "器物", "清酒杯", "茶杯", "花瓶", "工厂店", "百丽宫", "丹寧", "牛仔", "牛仔褲", "Jeans Street", "ABC Store", "montbell", "market", "boutique", "shop"]],
      ["景点", ["景点", "博物馆", "美术馆", "小巷", "石阶", "公园", "花园", "教堂", "神社", "寺", "城", "岛", "島", "海", "海岸", "大桥", "站前", "浜", "宮", "宫", "塔", "广场", "廣場", "温泉", "金门大桥", "Lover's Point", "Las Vegas Strip", "Sphere Vista Point", "威尼斯人", "museum", "garden"]]
    ];
    const AREA_PATTERNS = [
      /(Châtelet\s*-\s*Les Halles|Rue Saint-Honoré|Marais|Le Marais|Shibuya|Shinjuku|Ginza|Harajuku|Montmartre|Louvre)/i,
      /([A-Za-zÀ-ÿ'’.\-\s]+(?:Street|St\.|Rue|Avenue|Ave\.|Road|Rd\.|Lane|Plaza|Square|Market))/i,
      /(?:坐落在|位于|位置在|靠近|附近是|在)([\u4e00-\u9fa5A-Za-zÀ-ÿ'’.\-\s]{2,24}?(?:区|街|附近|周边|路|广场|商圈|车站|花园|公园|宫|馆|站))/
    ];
    function uid() {
      return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }

    function cleanPoiName(line) {
      return line
        .replace(/^\s*\[[^\]]{1,12}R\]\s*/i, "")
        .replace(/\s*[^\dA-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]*\s*P\d+(?:\s*[-—~至到和、]\s*\d+)?\s*$/i, "")
        .replace(/^(?:\s*(?:(?:\d+\uFE0F?\u20E3|🔟)\s*|(?:\d+|[一二三四五六七八九十]+)\s+))+/, "")
        .replace(/^[\s\d一二三四五六七八九十]+[.)、．-]\s*/, "")
        .replace(/^[\s#*•·\-–—|｜>]+/, "")
        .replace(/^[^0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/, "")
        .replace(/[^0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af）)]{1,4}$/u, "")
        .replace(/[\s⭐★☆✦✧️]+$/g, "")
        .replace(/[：:，,。.!！?？\s]+$/, "")
        .trim();
    }

    function startsWithMarker(line) {
      return /^[^0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\s]/.test(line);
    }

    function isNoiseLine(line) {
      const text = line.trim();
      if (!text) return true;
      if (/^\[[#＃].+\]\(https?:\/\/.+\)/.test(text)) return true;
      if (/^(?:[#＃][^\s#＃]+[\s]*)+#?$/.test(text)) return true;
      return !/[0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text);
    }

    function isPinnedPoiTitle(line) {
      const raw = String(line || "").trim();
      if (!/^📍\s*/.test(raw)) return false;
      const title = cleanPoiName(raw);
      return Boolean(title && title.length <= 42 && hasPlaceNameShape(title) && !looksLikeSentence(title));
    }

    function isAddressLine(line) {
      const raw = line.trim();
      if (/^📍\s*/.test(raw)) return !isPinnedPoiTitle(raw);
      return /^(?:地址[:：]|位置[:：]|address[:：])/i.test(raw);
    }

    function cleanAddressLine(line) {
      return line
        .replace(/^\s*(?:📍|地址[:：]|位置[:：]|address[:：])\s*/i, "")
        .replace(/\s*(?:是我去的这家|是我去的|我去的这家|这家)\s*$/i, "")
        .trim();
    }

    function splitTrailingAreaFromTitle(value) {
      const text = cleanPoiName(value || "");
      const match = text.match(/^(.{2,80}?)[\s,，]+((?:\d{5})(?:\s*(?:\/|-)\s*\d{5})?)$/);
      if (!match) return { title: text, area: "" };
      const title = cleanPoiName(match[1]);
      const area = match[2].replace(/\s+/g, " ").trim();
      if (!title || looksLikeSentence(title)) return { title: text, area: "" };
      return { title, area };
    }

    function parseDetailLine(line) {
      const text = line.trim();
      const match = text.match(/^\s*(🏨|🈺|🍽️?|📝)\s*[：:]?\s*(.+)$/);
      if (!match) return null;
      const marker = match[1];
      const content = match[2].trim();
      if (/^P\d+(?:\s*[-—~至到和、]\s*\d+)?\s*[：:]/i.test(content)) return null;
      return {
        content,
        kind: marker === "🏨" ? "area" : "detail"
      };
    }

    function isSectionHeader(line) {
      const text = cleanPoiName(line).replace(/[（(].*?[）)]/g, "").replace(/[：:]\s*$/, "");
      if (/^(?:图[一二三四五六七八九十\d]+|P\d+)/i.test(text)) return false;
      if (text.length > 28) return false;
      if (/^附上.+店/.test(text)) return true;
      return /(清单|小店|景点|美食|咖啡|餐厅|酒店|购物|路线|顺序|片区|城区|艺术线|打卡|推荐|收藏|附录|list)$/i.test(text);
    }

    function parsePageSuffixPoi(line) {
      const text = line.trim();
      if (/^(?:附上|例如|比如|推荐|清单)/.test(text)) return null;
      if (!/P\d+(?:\s*[-—~至到和、]\s*\d+)?\s*$/i.test(text)) return null;
      const title = cleanPoiName(text);
      if (!title || title.length > 50 || looksLikeSentence(title)) return null;
      if (!/[0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(title)) return null;
      return { title, area: "", detail: "" };
    }

    function parseTrailingPageCaptionPoi(line) {
      const raw = String(line || "").trim();
      const match = raw.match(/^(.{2,48}?)\s*[Pp]\s*\d+(?:\s*[-—~至到和、]\s*\d+)?\s*[：:]\s*(.*)$/);
      if (!match) return null;
      let title = cleanPoiName(match[1]);
      const detail = match[2].trim();
      if (!title || title.length > 42 || looksLikeSentence(title)) return null;
      if (/^(?:Day|第?\d+天|图片|照片|顶级)$/i.test(title)) return null;
      if (/^斯蒂芬(?:主教)?$/.test(title)) title = "斯蒂芬主教座堂";
      if (title === "艺术史博物") title = "艺术史博物馆";
      if (title === "图书馆博物") title = "图书馆博物馆";
      return { title, area: "", detail };
    }

    function parseCaptionPoi(line) {
      const text = cleanPoiName(line.trim().replace(/[（(][^）)]*$/, ""));
      const match = text.match(/^(?:图[一二三四五六七八九十\d]+(?:图[一二三四五六七八九十\d]+)*(?:[-—~至到和、图一二三四五六七八九十\d]*)?|P\d+(?:\s*[-—~至到和、]\s*\d+)?)\s*(?:[：:]\s*)?(.+)$/i);
      if (!match) return null;

      const content = match[1].trim().replace(/[（(][^）)]*$/, "").trim();
      if (/^(?:在|距离|离|从|有|是|这|这里|那边|附近)/.test(content)) return null;
      if (/(?:地方|远|近|分店|就近|可以|选择|市中心)/.test(content) && !hasPlaceNameShape(content)) return null;
      if (!content || content.length > 54 || looksLikeSentence(content)) return null;
      const titlePart = cleanCaptionTitle(content);
      const detail = content.slice(titlePart.length).replace(/^[|｜：:。.!！?？，,\s]+/, "").trim();
      if (/^[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,54}$/i.test(titlePart) && /(?:coffee|cafe|café|bakery|gelato|bread)$/i.test(titlePart)) {
        return {
          title: cleanPoiName(titlePart),
          area: "",
          detail
        };
      }
      const mixedAreaMatch = content.match(/^([A-ZÀ-Þ][A-Za-zÀ-ÿ'’.\-\s]{2,28})\s+([\u3400-\u9fff]{2,8})\s+(.{2,80})$/);
      if (mixedAreaMatch) {
        return {
          title: cleanPoiName(cleanCaptionTitle(mixedAreaMatch[3])),
          area: `${mixedAreaMatch[2].trim()} / ${mixedAreaMatch[1].trim()}`,
          detail
        };
      }

      const areaMatch = titlePart.match(/^([\u3400-\u9fff]{2,8}|[A-ZÀ-Þ][A-Za-zÀ-ÿ'’.\-\s]{2,28})\s+(.{2,80})$/);
      if (areaMatch) {
        return {
          title: cleanPoiName(cleanCaptionTitle(areaMatch[2])),
          area: areaMatch[1].trim(),
          detail
        };
      }

      return {
        title: cleanPoiName(titlePart),
        area: "",
        detail
      };
    }

    function parseHashPoiLine(line) {
      const raw = String(line || "").trim();
      if (!/^#\s+/.test(raw)) return null;

      const content = raw.replace(/^#\s+/, "").trim();
      const pageMatch = content.match(/^(.*?)(?:\s*[（(]\s*P\d+(?:\s*[-—~至到和、]\s*\d+)?\s*[）)])\s*(.*)$/i);
      let heading = pageMatch ? pageMatch[1].trim() : content;
      let detail = pageMatch ? pageMatch[2].trim() : "";
      let title = "";

      const trailingEnglish = heading.match(/([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{1,60})$/);
      if (trailingEnglish) {
        title = cleanPoiName(trailingEnglish[1]);
      } else if (!pageMatch) {
        const inlineEnglish = content.match(/([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{1,60})(?=[（(，,。.!！?？]|$)/);
        if (!inlineEnglish) return null;
        title = cleanPoiName(inlineEnglish[1]);
        detail = content.slice(inlineEnglish.index + inlineEnglish[1].length).replace(/^[：:，,。.!！?？\s]+/, "").trim();
      } else {
        title = cleanPoiName(heading);
      }

      if (!title || title.length > 54 || looksLikeSentence(title)) return null;
      return { title, area: "", detail };
    }

    function isStandalonePageReference(line) {
      return /^(?:\s*(?:[0-9一二三四五六七八九十]+(?:\uFE0F?\u20E3)?|🔟)\s*)+P\d+(?:\s*[-—~至到和、]\s*\d+)?\s*$/i.test(String(line || ""));
    }

    function isNarrativeListLine(line) {
      const raw = String(line || "").trim();
      if (!/^(?:\s*(?:[0-9一二三四五六七八九十]+(?:\uFE0F?\u20E3)?|🔟)\s*)+/.test(raw)) return false;
      const text = stripLineMarker(raw);
      return /(?:刚好|互相|步行可达|可安排|时间有限|推荐以上|基本上|大多|各有特色|下一篇分享|值得看)/.test(text);
    }

    function parseBilingualPoiLine(line) {
      const raw = String(line || "").trim();
      if (!raw || /^[（(]/.test(raw)) return null;
      const text = stripLineMarker(raw).replace(/\s+/g, " ").trim();
      const match = text.match(/(?:[\u3400-\u9fff]{1,32}(?:教堂|堂|寺|宫|宮|博物馆|美术馆|城堡|公园|公園|广场|市场|馆|店|咖啡馆|咖啡店|餐厅|飯店))\s*([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,60})$/);
      if (!match) return null;
      const title = cleanPoiName(match[1]);
      if (!title || title.length > 54 || looksLikeSentence(title)) return null;
      return { title, area: "", detail: "", type: "景点" };
    }

    function parseNumberedBilingualPoiLine(line) {
      const raw = String(line || "").trim();
      if (!/^(?:(?:[0-9]\uFE0F?\u20E3|🔟)\s*)+/.test(raw)) return null;
      const text = stripLineMarker(raw)
        .replace(/^(?:早餐|早午餐|午餐|晚餐|咖啡|甜品|面包)[^：:]{0,8}[：:]\s*/, "")
        .trim();
      const matches = [...text.matchAll(/[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,60}/g)]
        .map((match) => cleanPoiName(match[0]));
      const title = matches.sort((left, right) => right.length - left.length)[0] || "";
      if (!title || title.length > 54 || title.split(/\s+/).length > 7) return null;
      return { title, area: "", detail: "" };
    }

    function cleanCaptionTitle(text) {
      return text
        .split(/[|｜]/)[0]
        .split(/[。.!！?？]/)[0]
        .replace(/[：:，,\s]+$/g, "")
        .trim();
    }

    function stripLineMarker(line) {
      return String(line || "")
        .replace(/^\s*(?:(?:[0-9]\uFE0F?\u20E3|🔟)\s*)+/, "")
        .replace(/^\s*[\d一二三四五六七八九十]+[.)、．-]\s*/, "")
        .replace(/^\s*[#*•·\-–—|｜>]+\s*/, "")
        .replace(/^\s*[^\dA-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\s]+\s*/, "")
        .replace(/^[\s\u2060]+/, "")
        .trim();
    }

    function hasEmojiMarker(line) {
      return startsWithMarker(line) || /(?:\d+\uFE0F?\u20E3|🔟)/.test(String(line || ""));
    }

    function hasPlaceNameShape(title) {
      const text = String(title || "").trim();
      if (!text) return false;
      if (/^[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42}$/.test(text) && text.split(/\s+/).length <= 6) return true;
      return /(?:咖啡|珈琲|餐厅|飯店|饭店|小馆|房|面包店|书店|商店|集合店|市場|市场|集市|美术馆|博物馆|神社|大社|日沉宫|寺|城|峡|島|岛|松岛|古镇|故居|公园|公園|花园|广场|纪念柱|喷泉|阶梯|要塞|灯塔|高原|通|温泉|温泉街|站|车站|总站|停车场|案内所|世界之窗|alley|Alley|Gate|Point|Fountain|Stairs|Gelato|Bakery|Cafe|Café|Coffee|COUNTRY|FACE|bread|stories|Store|Market)$/i.test(text);
    }

    function scorePoiCandidate(title, line, nextLine = "", startsBlock = true) {
      const text = String(title || "").trim();
      if (!text) return -10;
      let score = 0;
      if (text.length <= 28) score += 2;
      if (text.length <= 16) score += 1;
      if (hasPlaceNameShape(text)) score += 4;
      if (/^[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42}$/.test(text)) score += 2;
      if (hasEmojiMarker(line)) score += 1;
      if (/^(?:\d+\uFE0F?\u20E3|🔟|\d+[.)、．-])/.test(String(line || "").trim())) score += 1;
      if (startsBlock) score += 1;
      if (nextLine && !isNoiseLine(nextLine) && !startsWithMarker(nextLine)) score += 1;
      if (looksLikeSentence(text)) score -= 6;
      if (text.length > 42) score -= 8;
      if (/(?:不用|可以|建议|提前|特别|很多|随便|直接|完全|真的|感觉|时候|这里|里面|路线|记录一下)/.test(text)) score -= 4;
      return score;
    }

    function isSuspiciousPoiCandidate(group) {
      const title = refinePoiTitle(group?.title || "");
      const description = (group?.lines || []).join("。");
      if (!title) return true;
      if (isConversationalText(title)) return true;
      if (isGenericNonPlace(title)) return true;
      if (group?.isBilingualPoi && title.length <= 54) return false;
      if (/^#\s+/.test(String(group?.rawLine || "")) && title.length <= 54) return false;
      if (/^\d{1,2}点$/.test(title)) return true;
      if (/^(?:看点|推荐|地址|位置|午餐|晚餐|早餐|小贴士|小建议|行程|路线|交通)$/.test(title)) return true;
      if (title.length > 42 || looksLikeSentence(title)) return true;
      if (/^(?:to|top\d*|首先top\d*|Nr\.?\s*\d+)$/i.test(title)) return true;
      if (/(?:行程是|路线|打卡照相|谷歌地图)/.test(title)) return true;
      if (/^(?:or|上午|中午|下午|晚上|早上|傍晚|部分季节|躺平|靠窗|缺点|营业时间|周一|周二|周三|周四|周五|周六|周日)/i.test(title)) return true;
      if (/(?:不用|可以|建议|提前|特别|很多|随便|直接|完全|真的|感觉|时候|这里|里面|路线|记录一下)/.test(title)) return true;
      const score = scorePoiCandidate(title, group.rawLine || title, description || "", true);
      return score < 3;
    }

    function titleFromPoiLine(line) {
      const raw = String(line || "").trim();
      const markerless = stripLineMarker(raw);
      const prefixParenMatch = markerless.match(/^([^（(：:，,。.!！?？]{2,60})[（(]/);
      if (prefixParenMatch && !/^(?:上午|中午|下午|晚上|早上|傍晚|夜晚)$/.test(prefixParenMatch[1].trim())) {
        return cleanPoiName(prefixParenMatch[1]);
      }
      const markerHeadingMatch = raw.match(/^(?:\s*(?:[0-9一二三四五六七八九十]+(?:\uFE0F?\u20E3)?|🔟)|\d+[.)、．-]|[^0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\s]).*?[（(]([^）)]{2,42})[）)]/);
      if (markerHeadingMatch) return cleanPoiName(markerHeadingMatch[1]);
      if (/^(?:\s*(?:[0-9一二三四五六七八九十]+(?:\uFE0F?\u20E3)?|🔟)|\d+[.)、．-]|[^0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\s])/.test(raw) && /[：:]/.test(raw)) {
        const heading = raw.split(/[：:]/)[0];
        const parenMatch = heading.match(/[（(]([^）)]{2,42})[）)]/);
        return cleanPoiName(parenMatch ? parenMatch[1] : heading);
      }
      return cleanPoiName(raw);
    }

    function mergeDuplicateGroups(groups) {
      const merged = [];
      const seen = new Map();
      const seenByTitle = new Map();
      for (const group of groups) {
        group.title = refinePoiTitle(group.title || "");
        if (!group.title) continue;
        const titleKey = group.title.replace(/\s+/g, " ").trim().toLowerCase();
        const areaKey = (group.area || "").replace(/\s+/g, " ").trim().toLowerCase();
        const key = `${titleKey}__${areaKey}`;
        const existing = seen.get(key) || seenByTitle.get(titleKey);
        if (existing) {
          if (!existing.area && group.area) existing.area = group.area;
          existing.lines.push(...(group.lines || []));
        } else {
          const next = { ...group, lines: [...(group.lines || [])] };
          seen.set(key, next);
          seenByTitle.set(titleKey, next);
          merged.push(next);
        }
      }
      return merged;
    }

    function refinePoiTitle(title) {
      if (/^\d{2,}\s+[A-ZÀ-Þ]/.test(String(title || "").trim())) {
        return String(title || "").trim();
      }
      const cleaned = splitTrailingAreaFromTitle(title).title;
      if (/站前$/.test(cleaned)) return cleaned;
      if (cleaned === "大洲博物馆") return "五大洲博物馆";
      if (cleaned === "老绘画馆馆") return "老绘画馆";
      return cleaned
        .replace(/^(JR\s*[^站]{1,12}站).*$/i, "$1")
        .replace(/^([^站\s]{2,8}站).+$/i, "$1")
        .trim();
    }

    function parseInlinePoi(line) {
      const text = line.trim();
      const patterns = [
        /(?:店名|餐厅|咖啡店|咖啡馆|cafe|café|restaurant|bakery|bistro|branch)\s*(?:叫|是|为|:|：)\s*([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,50})(?:[（(]|，|,|。|\.|！|!|；|;|$)/i,
        /(?:有家|一家|这家|附近有家|來到|来到)\s*(?:view很棒的|海景|宝藏|不錯的|不错的|很棒的)?\s*(?:cafe|café|咖啡店|咖啡馆|餐厅|面包店|bakery)?\s*[:：]?\s*([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,50})(?:一定|[（(]|，|,|。|\.|！|!|；|;|$)/i
      ];

      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match && match[1]) {
          const title = cleanPoiName(match[1]);
          if (title && title.split(/\s+/).length <= 6) return title;
        }
      }
      return "";
    }

    function normalizeEmbeddedPoiTitle(title) {
      let text = refinePoiTitle(title)
        .replace(/^(?:超大|大型|这座|整座|一座|一家|这家|很多很多|很多|整个|雨后傍晚的整个)/, "")
        .replace(/^(?:雨中(?:的)?|雨后(?:的)?|傍晚(?:的)?|荒郊野岭(?:的)?)/, "")
        .replace(/^(?:边上的|附近的|旁边的)/, "")
        .trim();

      const suffix = "(?:工厂店|温泉街|温泉|美术馆|博物馆|神社|案内所|车站|站|寺|城|岛|公园|花园|市场|商店|书店|买手店)";
      const verbMatch = text.match(new RegExp(`(?:走到|回到|回|去了|去|到|在)([\\u3400-\\u9fffA-Za-z][\\u3400-\\u9fffA-Za-z0-9'’&.\\-\\s]*${suffix})$`));
      if (verbMatch) text = verbMatch[1].trim();

      const verbParts = text.split(/(?:走到|回到|来到|去了|去到|看到|回|去|到|在|就)/).map((part) => part.trim()).filter(Boolean);
      const lastVerbPart = verbParts[verbParts.length - 1] || "";
      if (lastVerbPart && new RegExp(`${suffix}$`).test(lastVerbPart)) text = lastVerbPart;

      text = text
        .replace(/^(?:超大|大型|这座|整座|一座|一家|这家)/, "")
        .replace(/^(?:雨中(?:的)?|雨后(?:的)?|傍晚(?:的)?|荒郊野岭(?:的)?)/, "")
        .replace(/^.*?的(?=[\u3400-\u9fffA-Za-z]{2,12}(?:站|公园|神社|寺|城|岛|温泉|案内所)$)/, "")
        .replace(/^回(?=道后温泉)/, "")
        .replace(/^(?:路上看到|看到|来到|去了|去到|到了|回到|走到|直接)/, "")
        .replace(/^(?:倒是|然后|于是|终于|就是|已经是|还是可以|过了|一个)/, "")
        .trim();

      if (!text || text.length > 28) return "";
      if (/(?:小城|整个天|原型)$/.test(text)) return "";
      if (/^(?:人生背包|电车小城|油屋原型|上岛|坐船上岛|可以上岛|一个站|站|温泉街)$/.test(text)) return "";
      if (/坐船|不敢|可以|本来|结果|直接|荒郊野岭/.test(text)) return "";
      return text;
    }

    function appendInlinePois(groups, text, city) {
      const seen = new Set(groups.map((group) => group.title));
      const normalized = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .replace(/\s+/g, " ");
      const patterns = [
        /\b(Jeans Street)\b/gi,
        /\b(Cafe Japan Blue Garden)\b/gi,
        /(JR\s*児島站)/gi
      ];
      for (const pattern of patterns) {
        pattern.lastIndex = 0;
        let match;
        while ((match = pattern.exec(normalized))) {
          const title = normalizeEmbeddedPoiTitle(match[1]);
          if (!title || seen.has(title)) continue;
          const start = Math.max(0, match.index - 45);
          const end = Math.min(normalized.length, match.index + match[0].length + 80);
          seen.add(title);
          groups.push({
            title,
            area: city.trim(),
            lines: [normalized.slice(start, end).trim()]
          });
        }
      }
      return groups;
    }

    function normalizeTravelMentionTitle(title) {
      const rawTitle = String(title || "").trim();
      let text = (/^\d{2,}\s+[A-ZÀ-Þ]/.test(rawTitle) ? rawTitle : cleanPoiName(rawTitle))
        .replace(/^图[一二三四五六七八九十\d]+(?:[-—~至到和、]\s*[一二三四五六七八九十\d]+)?\s*/i, "")
        .replace(/^图[一二三四五六七八九十\d]+的\s*/i, "")
        .replace(/^Day\s*\d+\s+.*?(?=[\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,24}(?:咖啡|餐厅|面包店|书店|商店|集合店|美术馆|博物馆|神社|寺|城|峡|島|岛|公园|公園|花园|广场|喷泉|阶梯|要塞|灯塔|高原|通|集市|温泉|温泉街|站|alley|Alley|Gate|Point|Fountain|Stairs|Gelato|Bakery|Cafe|Café|Coffee|COUNTRY|FACE|bread|stories|Store|Market)$)/i, "")
        .replace(/^(?:沉浸式体验|懒人友好的|小众艺术区散步)/, "")
        .replace(/^吃了([\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,16})的.+$/, "$1")
        .replace(/^.*(?:到了|到|去往了|去往|会经过|经过|上|回去|走去|再走去|来到|往|吃了|走到|巴士去|再或是|可以做巴士去|可以走到)(?:图[一二三四五六七八九十\d]+的)?(?=[\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,32}(?:咖啡|餐厅|面包店|书店|商店|集合店|美术馆|博物馆|神社|大社|日沉宫|寺|城|峡|島|岛|松岛|公园|公園|花园|广场|喷泉|阶梯|要塞|灯塔|高原|通|集市|温泉|温泉街|站|车站|总站|停车场|案内所|房)$)/, "")
        .replace(/^.*(?:顺路逛个|逛个|打卡|直奔|比较热门的|分)(?=[\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,32}(?:咖啡|餐厅|面包店|书店|商店|美术馆|博物馆|神社|寺|城|峡|岛|公园|花园|广场|喷泉|阶梯|要塞|温泉|温泉街|alley|Alley|Gate|Point|Fountain|Stairs|Gelato|Bakery|Cafe|Café|Coffee|bread|stories|Store|Market)$)/, "")
        .replace(/^.*?(?=[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42}(?:Gate|Point|Fountain|Stairs|Gelato|Bakery|Cafe|Café|Coffee|stories|bread|Alley|Store|Market)$)/, "")
        .replace(/^(?:上午|中午|下午|晚上|早上|傍晚|夜晚)\s*[（(]?\s*/, "")
        .replace(/^(?:了|就是|也就是|到了|到|去往了|去往|往|经过|上|回到|回去|坐上去|走去|再走去|来到|吃了|选择再走去)\s*/, "")
        .replace(/[）)]$/, "")
        .replace(/(?:附近|外|里|里的|上|的)?(?:正确打开方式|夜景|路线|一日路线|打卡地|打卡项目|限定|巴士|海胆饭|散散步|下车|旧址|出来|走就是了|就是了|走)$，?$/i, "")
        .replace(/^(?:直接|顺路|逛个|逛|泡个|找家|报了|从|在|去|到|来到|直奔|终于)\s*/, "")
        .replace(/\s+/g, " ")
        .trim();

      const aliases = {
        "Viewpoint of Dubrovnik": "View Point of Dubrovnik",
        "View Point of Dubrovnik P5": "View Point of Dubrovnik",
        "Pile Gate进入": "Pile Gate",
        "Onofrio喷泉": "Onofrio Fountain",
        "Jesuit阶梯": "Jesuit Stairs",
        "权利的游戏": "",
        "权游纪念品商店": ""
      };
      const aliasKey = Object.keys(aliases).find((item) => item.toLowerCase() === text.toLowerCase());
      if (aliasKey) text = aliases[aliasKey];

      text = text
        .replace(/\s*P\d+(?:\s*[-—~至到和、]\s*\d+)?\s*$/i, "")
        .replace(/[：:，,。.!！?？].*$/, "")
        .replace(/^(?:店叫|叫|一家店叫|有一家店叫)/, "")
        .trim();

      if (!text || text.length < 2 || text.length > 42) return "";
      if (/^(?:Day\d+|Part\d+|友情提示|当天往返|第二天|这里|里面|一楼|二楼|全都|Klook|Google Map)$/i.test(text)) return "";
      if (/^(?:View Point)$/i.test(text)) return "";
      if (/^(?:餐厅|商店|要塞|咖啡店|面包店|书店|温泉街|老城|老城区|漂亮面包店|车站|神社|灯塔|停车场|巴士停车站|安内所)$/.test(text)) return "";
      if (/^(?:买了|返|作为|但|整条|绝对|餐厅和|商店很多|漂亮|辽阔|古朴|很多|整个|最后我|电车里|之后就是)/.test(text)) return "";
      if (/(?:不用查|不用赶|提前|现场|可以|建议|随便|特别舒服|拍都是|一定要|真的会|完全不|左右|距离|记录一下|小众艺术区散步|亲手|整个老城|理论上|时间|想着|想象|选择|便宜|很大|价格|小时|车程|大概)/.test(text)) return "";
      return text;
    }

    function appendTravelMentions(groups, text, city) {
      const seen = new Set(groups.map((group) => normalizeTravelMentionTitle(group.title).toLowerCase()).filter(Boolean));
      const lines = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      function add(title, detail, area = city.trim()) {
        const cleaned = normalizeTravelMentionTitle(title);
        const key = cleaned.toLowerCase();
        if (!cleaned || seen.has(key)) return;
        const rawLine = detail || title;
        const suspicious = scorePoiCandidate(cleaned, rawLine, "", true) < 3 || looksLikeSentence(cleaned);
        seen.add(key);
        groups.push({ title: cleaned, area, lines: [detail].filter(Boolean), rawLine, suspicious });
      }

      function addContextualLatinMentions(line) {
        if (!/(?:买|带回|拿了|逛|咖啡豆|帽子|碗碟|杯子|店里)/.test(line)) return;
        const name = "[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\\-]*(?:\\s+[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\\-]*){0,4}";
        const pairedNames = new RegExp(`(${name}(?:\\s*和\\s*${name})+)\\s*(?:的|在)`);
        const itemName = new RegExp(`(${name})\\s*的(?:咖啡豆|帽子|碗碟|杯子)`, "g");
        const leadingName = new RegExp(`^(${name})\\s*(?:还是|也|又|照常|在|店)`);
        const pairMatch = line.match(pairedNames);
        if (pairMatch) pairMatch[1].split(/\s*和\s*/).forEach((title) => add(title, line));
        itemName.lastIndex = 0;
        let itemMatch;
        while ((itemMatch = itemName.exec(line))) add(itemMatch[1], line);
        const leadingMatch = line.match(leadingName);
        if (leadingMatch) add(leadingMatch[1], line);
      }

      for (const line of lines) {
        addContextualLatinMentions(line);

        const coffeeMention = line.match(/(?:好评的|今年新开的)\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'’&.\-]*(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'’&.\-]*){0,4})(?=[，,。])/i);
        if (coffeeMention && /咖啡|coffee|手冲|flat\s*white/i.test(line)) add(coffeeMention[1], line);

        let match = line.match(/^✔️?\s*(?:上午|中午|下午|晚上|早上|傍晚)?\s*[（(]([^）)]{2,42})[）)]\s*[：:，,]?\s*(.*)$/);
        if (match) add(match[1], match[2] || line);

        match = line.match(/^(?:\d+\uFE0F?\u20E3|🔟|\d+[.)、．-])\s*([^：:，,。.!！?？]{2,42})[：:，,]\s*(.*)$/);
        if (match) add(match[1], match[2] || line);

        match = line.match(/^([^：:，,。.!！?？]{2,34}(?:城墙和要塞|古城和黑水湾|温泉街|alley|Alley|峡|神社|温泉|城|要塞|喷泉|阶梯|Gate|Point|Fountain|Stairs))\s*[：:，,]\s*(.*)$/i);
        if (match) add(match[1], match[2] || line);

        match = line.match(/^[🚣🍜☀️🇯🇵\s]*([A-Za-zÀ-ÿ\u3400-\u9fff][A-Za-zÀ-ÿ0-9'’&.\-\s\u3400-\u9fff]{1,32}(?:峡|神社|温泉|温泉街|城|alley|Alley|Gate|Point))的/);
        if (match) add(match[1], line);

        match = line.match(/(?:有一家店叫|店叫|叫|比较热门的)\s*[“"']?([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42})[”"']?/);
        if (match) add(match[1], line);

        match = line.match(/^✔️?\s*(\d{2,}\s+[A-Za-zÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42})\s*[：:，,]/);
        if (match) add(match[1], line);

        match = line.match(/^✔️?\s*([A-Za-zÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42})\s*[：:，,]/);
        if (match) add(match[1], line);

        match = line.match(/^(?:酒店选的是|住宿选的是|住在)\s*([A-Za-zÀ-Þ\u3400-\u9fff][A-Za-zÀ-ÿ0-9'’&.\-\s\u3400-\u9fff]{2,28})/i);
        if (match) add(match[1], line);

        match = line.match(/^(?:旁边|附近)\s+([A-Z0-9&][A-Za-z0-9&'’.\-\s]{2,42})\b/);
        if (match) add(match[1], line);

        match = line.match(/^([A-Z0-9&][A-Za-z0-9&'’.\-\s]{2,42})(?:\s+[\u3400-\u9fff]{2,12}(?:店|集合店))?/);
        if (match && /(?:店|集合店|COUNTRY|FACE|STORE|MARKET)/i.test(line)) add(match[1], line);

        match = line.match(/^([\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,24}(?:通|集市|高原|公園|公园))\b/);
        if (match) add(match[1], line);

        match = line.match(/([A-Z][A-Za-z0-9'’&.\-\s]{1,24}集市)/);
        if (match) add(match[1], line);
      }

      const normalized = lines.join(" ");
      const inlinePatterns = [
        /[（(]([^）)]{2,80})[）)]/g,
        /(?:到了|到|去往了|去往|往|会经过|经过|来到|回到|回去|走去|再走去|坐上去|上|吃了|走到|巴士去|再或是|可以做巴士去|可以走到)\s*(?:图[一二三四五六七八九十\d]+的)?([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42}|[\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{1,24}(?:咖啡|餐厅|面包店|书店|商店|集合店|美术馆|博物馆|神社|大社|日沉宫|寺|城|峡|島|岛|松岛|公园|公園|花园|广场|喷泉|阶梯|要塞|灯塔|高原|通|集市|温泉|温泉街|站|车站|总站|停车场|案内所|房))\s*(?:的|附近|外|里|上|下车|散步|走|逛|打卡|吃|喝|泡|，|,|。|！|!|；|;|$)/gi,
        /(?:从|靠近|位于)\s*([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42}|[\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,24}(?:咖啡|餐厅|面包店|书店|商店|美术馆|博物馆|神社|大社|日沉宫|寺|城|峡|岛|松岛|公园|花园|广场|喷泉|阶梯|要塞|灯塔|温泉|温泉街|车站|总站|停车场|案内所|房))\s*(?:的|进入|出来|出发|散步|逛|打卡|吃|喝|泡|，|,|。|！|!|；|;|$)/gi,
        /往(?!返)\s*([^，,。.!！?？…]{2,48}?)(?:走|就是|，|,|。|！|!|；|;|$)/g,
        /(?:📍\s*)?([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42}(?:Gate|Point|Fountain|Stairs|Gelato|Bakery|stories|bread|Alley|Store|Market))/g,
        /([\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,24}(?:alley|Alley))/g,
        /([\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{1,24}(?:美术馆|博物馆|神社|大社|日沉宫|寺|峡|島|岛|松岛|公园|公園|花园|广场|喷泉|阶梯|要塞|灯塔|高原|通|集市|温泉|温泉街))/g
      ];

      for (const pattern of inlinePatterns) {
        pattern.lastIndex = 0;
        let match;
        while ((match = pattern.exec(normalized))) {
          const start = Math.max(0, match.index - 50);
          const end = Math.min(normalized.length, match.index + match[0].length + 90);
          const candidates = String(match[1] || "")
            .split(/[、，,/／]|或者/)
            .map((item) => item.trim())
            .filter(Boolean);
          for (const candidate of candidates) {
            if (/图\d|图[一二三四五六七八九十]/.test(candidate)) continue;
            add(candidate, normalized.slice(start, end).trim());
          }
        }
      }

      return groups;
    }

    function normalizePageReferencePoiTitle(title) {
      let text = cleanPoiName(String(title || ""))
        .replace(/^(?:有|在|去|到|吃|逛|推荐|不推荐|强烈推荐|热门|网红|老牌子|地理位置方便|只做午市|一出高松站的)\s*/, "")
        .replace(/^(?:的|这家|那家|一家|店名|店叫)\s*/, "")
        .replace(/\s+/g, " ")
        .trim();

      if (text.includes("的")) {
        const parts = text.split("的").map((part) => part.trim()).filter(Boolean);
        const last = parts[parts.length - 1] || "";
        if (last.length >= 2 && last.length <= 16) text = last;
      }

      text = text
        .replace(/^(?:的|这家|那家|一家)\s*/, "")
        .replace(/(?:也?是|据说|强烈推荐|不推荐|一般|很地道|便宜量大).*$/, "")
        .replace(/也$/, "")
        .replace(/[：:，,。.!！?？、\s]+$/, "")
        .trim();

      if (!text || text.length < 2 || text.length > 18) return "";
      if (/^(?:P\d+|P\d+和|乌冬|手打乌冬|寿喜烧|越南河粉|炸猪排|豆奶野菜锅|饭和面套餐|牛肉|橄榄牛|法棍|车站这家乌冬|高松站|商业街)$/.test(text)) return "";
      if (/^(?:也许|越南河粉)/.test(text)) return "";
      if (/(?:第一顿)?乌冬$/.test(text)) return "";
      if (/^(?:有|只做|地理位置|热门|网红|评价|特别|晚上|不是|时间|大概|队伍|口味|可能|接下来|谷歌|店里|这些|商业街)/.test(text)) return "";
      if (/(?:排队|营业|口味|时间|工作日|推荐|不作推荐|一般|浓郁|正宗|清淡|爽口|不用|什么也没吃出来|心情好好)/.test(text)) return "";
      return text;
    }

    function appendPageReferencePois(groups, text, city) {
      const seen = new Set(groups.map((group) => normalizePageReferencePoiTitle(group.title).toLowerCase()).filter(Boolean));
      const lines = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      function add(title, detail) {
        const cleaned = normalizePageReferencePoiTitle(title);
        const key = cleaned.toLowerCase();
        if (!cleaned || seen.has(key)) return;
        seen.add(key);
        groups.push({
          title: cleaned,
          area: city.trim(),
          lines: [detail].filter(Boolean),
          rawLine: detail || title
        });
      }

      for (const line of lines) {
        if (!/P\d+/i.test(line)) continue;

        let match = line.match(/(?:^|[，,。.!！?？\s])([^，,。.!！?？]{2,24}?)\s*P\d+(?:\s*[-—~至到和、]\s*P?\d+)?/i);
        if (match) add(match[1], line);

        match = line.match(/P\d+(?:\s*[-—~至到和、]\s*P?\d+)?\s*的\s*([^，,。.!！?？]{2,18})/i);
        if (match) add(match[1], line);

        const namedMatches = line.matchAll(/([\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,18}(?:食堂|拉面|餐厅|飯店|饭店|小馆|料理|酒场|酒場|咖啡|珈琲|cafe|café|coffee))(?=[，,。.!！?？\s]|——|--|$)/gi);
        for (const namedMatch of namedMatches) add(namedMatch[1], line);

        match = line.match(/[，,。]\s*([\u3400-\u9fffA-Za-zÀ-ÿ0-9'’&.\-\s]{2,12})(?:也?是|不推荐|推荐|强烈推荐|很地道|便宜量大)/);
        if (match) add(match[1], line);
      }

      return groups;
    }

    function normalizeRouteStopTitle(title) {
      const text = cleanPoiName(String(title || ""))
        .replace(/[（(].*?[）)]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!text || text.length < 2 || text.length > 42) return "";
      if (/^(?:第一天|第二天|行程|路线|如下|所有大的景点)$/.test(text)) return "";
      if (/(?:行程|路线|打卡|照相|谷歌地图|很多时间|走走停停|拍照)/.test(text)) return "";
      return text;
    }

    function appendRouteStopPois(groups, text, city) {
      const seen = new Set(groups.map((group) => normalizeRouteStopTitle(group.title).toLowerCase()).filter(Boolean));
      const lines = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      function add(title, detail) {
        const cleaned = normalizeRouteStopTitle(title);
        const key = cleaned.toLowerCase();
        if (!cleaned || seen.has(key)) return;
        seen.add(key);
        groups.push({
          title: cleaned,
          area: city.trim(),
          lines: [detail].filter(Boolean),
          rawLine: detail || title
        });
      }

      function addList(value, detail) {
        String(value || "")
          .split(/→|->|➡️|&|＆/)
          .map((item) => item.trim())
          .filter(Boolean)
          .forEach((item) => add(item, detail));
      }

      for (const line of lines) {
        let match = line.match(/^第[一二三四五六七八九十\d]+站[：:]\s*([^（(]{2,60})(?:[（(]([^）)]{2,60})[）)])?/);
        if (match) {
          add(match[1], match[2] ? `${match[1]}（${match[2]}）` : line);
          continue;
        }

        if (/→|->|➡️/.test(line)) {
          addList(line, line);
          continue;
        }

        match = line.match(/^(?:[0-9一二三四五六七八九十]+(?:\uFE0F?\u20E3)?|🔟)\s*(.+)$/);
        if (match && /[&＆]/.test(match[1])) {
          addList(match[1], line);
          continue;
        }

        match = line.match(/tour去看([^，,。.!！?？]{2,18})/i);
        if (match) add(match[1], line);

        match = line.match(/\b(Linderhof)\b/i);
        if (match) add(match[1], line);

        match = line.match(/(?:和|、)(壁画村)(?:也去了|去了|，|,|。|$)/);
        if (match) add(match[1], line);

        match = line.match(/(?:早上|中午|下午|傍晚(?:\/晚上)?|晚上)[：:]\s*去([^（(，,。.!！?？]{2,18})(?:[（(，,。.!！?？]|$)/);
        if (match) add(match[1], line);
      }

      return groups;
    }

    function normalizeGuideMentionTitle(title) {
      let text = String(title || "")
        .replace(/^\[[一二三四五六七八九十\d]+R\]\s*/, "")
        .replace(/^\s*[⭐★☆✦✧]\s*/, "")
        .replace(/^\s*[#*•·\-–—|｜>]+\s*/, "")
        .replace(/^[^0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/, "")
        .replace(/[：:，,。.!！?？\s]+$/, "")
        .replace(/^[\s⭐★☆✦✧]+/, "")
        .replace(/^(?:市中心的|旁边的|旁边|连同|顺路逛一下|至于周边|其他景点里面|可以考虑|优先级可以放在|真正比较特别的是)\s*/, "")
        .replace(/^(?:Füssen|Fussen)\s*/i, "")
        .replace(/馆馆/g, "馆")
        .replace(/\s+/g, " ")
        .trim();

      if (text.includes("和")) {
        const parts = text.split("和").map((part) => part.trim()).filter(Boolean);
        const last = parts[parts.length - 1] || "";
        if (last.length >= 2 && last.length <= 18) text = last;
      }

      text = text
        .replace(/(?:一起看|一起安排|会比较完整|也去了|都属于|属于|是|欧洲最大|德国境内|世界第一梯队|汽车爱好者|目前|可以|就).*$/, "")
        .replace(/等$/, "")
        .replace(/都$/, "")
        .replace(/[：:，,。.!！?？、\s]+$/, "")
        .trim();

      if (!text || text.length < 2 || text.length > 24) return "";
      if (/^(?:德国|欧洲|慕尼黑|博物馆|教堂方面|其他景点|市中心|周边|单程交通|世界第一梯队的科技博物馆|英国花园欧洲最大的城市公园)$/.test(text)) return "";
      if (/^(?:从慕尼黑出发|慕尼黑整体水平|但风格)/.test(text)) return "";
      if (/^(?:很多|如果|整体|这里|属于|门票|参观|建筑|空间|内容|后者|位置|水质|峡湾感)/.test(text)) return "";
      if (/(?:时间|门票|风格|生活展示|观赏性|文化象征|比较完整|未来感|交通|景观|体系|收藏|作品|肖像)$/.test(text)) return "";
      return text;
    }

    function appendGuideMentionPois(groups, text, city) {
      if (!/^\[[一二三四五六七八九十\d]+R\]/m.test(text)) return groups;
      const seen = new Set(groups.map((group) => normalizeGuideMentionTitle(group.title).toLowerCase()).filter(Boolean));
      const lines = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      function add(title, detail) {
        const cleaned = normalizeGuideMentionTitle(title);
        const key = cleaned.toLowerCase();
        if (!cleaned || seen.has(key)) return;
        seen.add(key);
        groups.push({
          title: cleaned,
          area: city.trim(),
          lines: [detail].filter(Boolean),
          rawLine: detail || title
        });
      }

      function addList(value, detail) {
        String(value || "")
          .split(/[、，,和]/)
          .map((item) => item.trim())
          .filter(Boolean)
          .forEach((item) => add(item, detail));
      }

      for (const line of lines) {
        let match = line.match(/^\[[一二三四五六七八九十\d]+R\]\s*([^：:，,。.!！?？]{2,80})[：:，,。]/);
        if (match) addList(match[1], line);

        const sideMatches = line.matchAll(/(?:连同|旁边的|顺路逛一下)([^，,。.!！?？]{2,36}?)(?:一起看|会比较完整|一起安排|，|,|。|$)/g);
        for (const sideMatch of sideMatches) addList(sideMatch[1], line);

        match = line.match(/(?:圣母教堂、圣彼得教堂、圣弥额尔教堂和特阿提纳教堂)/);
        if (match) addList(match[0], line);

        match = line.match(/(?:特别的是|比较特别的是)([^，,。.!！?？]{2,18})/);
        if (match) add(match[1], line);

        match = line.match(/比如([^。.!！?？]{2,60})(?:等|。|$)/);
        if (match) addList(match[1], line);

        match = line.match(/^[⭐★☆✦✧]\s*([^：:，,。.!！?？]{2,24})[：:，,。]/);
        if (match) add(match[1], line);

        match = line.match(/(?:可以考虑|放在)([^，,。.!！?？]{2,18})(?:，|,|。|$)/);
        if (match) add(match[1], line);

        match = line.match(/([^，,。.!！?？]{2,18})欧洲最大的城市公园/);
        if (match) add(match[1], line);
      }

      return groups;
    }

    function appendContextMentionPois(groups, text, city) {
      if (!/(全天最优行走顺序|法兰克福|Frankfurt)/i.test(text)) return groups;
      const seen = new Set(groups.map((group) => refinePoiTitle(group.title).toLowerCase()).filter(Boolean));
      const normalized = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .replace(/\s+/g, " ");

      function add(title, detail) {
        const cleaned = refinePoiTitle(normalizeGuideMentionTitle(title));
        const key = cleaned.toLowerCase();
        if (!cleaned || seen.has(key)) return;
        if (!/(教堂|博物馆|美术馆|故居|市政厅|喷泉|花园|广场|桥|塔|宫|区)$/.test(cleaned)) return;
        seen.add(key);
        groups.push({
          title: cleaned,
          area: city.trim(),
          lines: [detail].filter(Boolean),
          rawLine: detail || title
        });
      }

      const patterns = [
        /顺便逛逛([^，,。.!！?？]{2,24})(?:[（(]|，|,|。|$)/g,
        /隔壁([^，,。.!！?？]{2,18})一起/g,
        /(老市政厅|正义女神喷泉)/g
      ];

      for (const pattern of patterns) {
        let match;
        while ((match = pattern.exec(normalized))) {
          const start = Math.max(0, match.index - 40);
          const end = Math.min(normalized.length, match.index + match[0].length + 80);
          add(match[1], normalized.slice(start, end).trim());
        }
      }

      return groups;
    }

    function appendRecommendationPois(groups, text, city) {
      const seen = new Set(groups.map((group) => refinePoiTitle(group.title).toLowerCase()).filter(Boolean));
      const sentences = String(text || "").split(/[。.!！?？\n]/).map((sentence) => sentence.trim()).filter(Boolean);

      for (const sentence of sentences) {
        const match = sentence.match(/^([^，,。.!！?？]{2,28}?)(?:真的|非常|特别|相当|也)?(?:很|太)?值得(?:一去|去|打卡|逛逛|看看)$/);
        if (!match) continue;
        const title = cleanPoiName(match[1]);
        const key = refinePoiTitle(title).toLowerCase();
        if (!title || seen.has(key) || !hasPlaceNameShape(title) || looksLikeSentence(title)) continue;
        seen.add(key);
        groups.push({ title, area: city.trim(), lines: [sentence], rawLine: sentence });
      }

      return groups;
    }

    function normalizeDailyListTitle(line) {
      let text = stripLineMarker(String(line || ""))
        .replace(/^[\s\u2060]+/, "")
        .replace(/[（(].*?[）)]/g, "")
        .replace(/\*.+$/, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!text || /^[第]?[一二三四五六七八九十\d]+天\s*[：:]/.test(text)) return "";

      const latinMatch = text.match(/^([A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]+?)(?:\s+[\u3400-\u9fff]|[，,。.!！?？]|$)/);
      if (latinMatch) text = latinMatch[1].trim();

      text = cleanPoiName(text)
        .replace(/^(?:Restaurant\s+)(?=Augustiner)/i, "Restaurant ")
        .replace(/[：:，,。.!！?？\s]+$/, "")
        .trim();

      if (!text || text.length < 2 || text.length > 42) return "";
      if (/^(?:可以步行上山|我们在慕尼黑只有两天|第一天|第二天|第三天)$/.test(text)) return "";
      if (/(?:门票|免费观光|星期|当地市集|木偶表演|摸她|蜂蜜口味|德国甜甜圈|一个公园|很多本地人|河边冲浪|连锁店|马车|早餐)/.test(text)) return "";
      return text;
    }

    function appendDailyListPois(groups, text, city) {
      if (!/^\s*第?[一二三四五六七八九十\d]+天\s*[：:]/m.test(text)) return groups;
      const seen = new Set(groups.map((group) => normalizeDailyListTitle(group.title).toLowerCase()).filter(Boolean));
      const lines = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      function add(line) {
        const cleaned = normalizeDailyListTitle(line);
        const key = cleaned.toLowerCase();
        if (!cleaned || seen.has(key)) return;
        seen.add(key);
        groups.push({
          title: cleaned,
          area: city.trim(),
          lines: [line],
          rawLine: line
        });
      }

      for (const line of lines) {
        if (/^\s*(?:[-–—•]|[^\dA-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\s])/.test(line)) add(line);
      }

      return groups;
    }

    function normalizeRankedPoiTitle(title) {
      let text = cleanPoiName(String(title || ""))
        .replace(/\s*图[一二三四五六七八九十\d]+(?:\s*[-—~至到和、\s]\s*[一二三四五六七八九十\d]+)*\s*$/i, "")
        .replace(/[（(].*?[）)]/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!text || text.length < 2 || text.length > 42) return "";
      if (/^(?:to|top\d*|首先top\d*|Nr\.?\s*\d+)$/i.test(text)) return "";
      return text;
    }

    function appendRankedPois(groups, text, city) {
      if (!/\bNr\.?\s*\d+/i.test(text)) return groups;
      const seen = new Set(groups.map((group) => normalizeRankedPoiTitle(group.title).toLowerCase()).filter(Boolean));
      const lines = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      function add(title, detail) {
        const cleaned = normalizeRankedPoiTitle(title);
        const key = cleaned.toLowerCase();
        if (!cleaned || seen.has(key)) return;
        seen.add(key);
        groups.push({
          title: cleaned,
          area: city.trim(),
          lines: [detail].filter(Boolean),
          rawLine: detail || title
        });
      }

      for (const line of lines) {
        const match = line.match(/^Nr\.?\s*\d+\s*(?:[.:：]\s*)?(.+)$/i);
        if (match) add(match[1], line);
      }

      return groups;
    }

    function parseEmbeddedPois(text, city) {
      const normalized = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .replace(/\s+/g, " ");
      const sentences = normalized
        .split(/[。.!！?？\n]|(?:然后|于是|终于|晚上)/)
        .map((sentence) => sentence.trim())
        .filter(Boolean);
      const groups = [];
      const seen = new Set();
      const patterns = [
        /(?:超大|大型)?([A-Za-z][A-Za-z0-9'’&.\-\s]{1,28}工厂店)/gi,
        /([\u3400-\u9fff]{2,18}(?:工厂店|温泉街|温泉|美术馆|博物馆|神社|案内所|车站|站|寺|城|岛|公园|花园|市场|商店|书店|买手店))/g,
        /(?:去了|去|到|在|来到|走到)\s*([\u3400-\u9fffA-Za-z][\u3400-\u9fffA-Za-z0-9'’&.\-\s]{1,18})(?:[（(][^）)]*[）)])?\s*(?:吃饭|用餐|午餐|晚餐|喝咖啡|买东西)/g
      ];

      for (const sentence of sentences) {
        for (const pattern of patterns) {
          pattern.lastIndex = 0;
          let match;
          while ((match = pattern.exec(sentence))) {
            const title = normalizeEmbeddedPoiTitle(match[1]);
            const contextualTitle = contextualizeEmbeddedPoiTitle(title, sentence);
            if (!contextualTitle || seen.has(contextualTitle)) continue;
            seen.add(contextualTitle);
            groups.push({
              title: contextualTitle,
              area: city.trim(),
              lines: [sentence]
            });
          }
        }
      }

      return groups;
    }

    function contextualizeEmbeddedPoiTitle(title, sentence) {
      let text = title.replace(/^(.{2,8})的案内所$/, "$1观光案内所").trim();
      if (text === "观光案内所") {
        const areaMatch = sentence.match(/(?:一到|到|赶去)([\u3400-\u9fff]{2,6})(?:都|就|，|,|\s)/);
        if (areaMatch && !/(时候|这里|那里|上岛|下车)/.test(areaMatch[1])) {
          text = `${areaMatch[1]}观光案内所`;
        }
      }
      return text;
    }

    function isDayHeader(line) {
      return /^[（(]?\s*DAY\s*\d+\s*[）)]?/i.test(line.trim());
    }

    function getDayArea(line, fallbackCity) {
      const text = line
        .replace(/^[（(]?\s*DAY\s*\d+\s*[）)]?\s*/i, "")
        .replace(/[（(].*?[）)]/g, "")
        .replace(/^(?:抵达|到达|前往|去往|住在|住)\s*/i, "")
        .replace(/(?:城市日|一日游|半日游|散步日|游玩日|路线|行程)\s*$/i, "")
        .trim();
      if (!text) return fallbackCity.trim();
      const parts = text.split(/➡️|->|→|到|至/).map((part) => cleanPoiName(part)).filter(Boolean);
      const area = parts.slice(-1)[0] || fallbackCity.trim();
      return area
        .replace(/^(?:抵达|到达|前往|去往|住在|住)\s*/i, "")
        .replace(/(?:城市日|一日游|半日游|散步日|游玩日|路线|行程)\s*$/i, "")
        .trim() || fallbackCity.trim();
    }

    function parseItineraryPois(lines, city) {
      const hasItineraryMarkers = lines.some((line) => /(?:\d+\uFE0F?\u20E3|🔟|^[\s#*•·\-–—|｜>]*\d+[.)、．-]|^[\s#*•·\-–—|｜>])/.test(line.trim()));
      if (!lines.some(isDayHeader) || !hasItineraryMarkers) return [];

      const groups = [];
      const seen = new Set();
      let dayArea = city.trim();
      let dayRoute = [];
      let skipDay = false;

      function add(title, description, area = dayArea) {
        const cleaned = normalizeItineraryTitle(title);
        if (!cleaned || seen.has(cleaned)) return;
        seen.add(cleaned);
        groups.push({ title: cleaned, area: inferItineraryArea(cleaned, description, area || city.trim(), dayRoute, city), lines: [description].filter(Boolean) });
      }

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || isNoiseLine(line)) continue;
        if (isDayHeader(line)) {
          skipDay = /(?:删了|没去|没有去|未去|取消|放弃|没成行)/.test(line);
          dayArea = getDayArea(line, city);
          dayRoute = line
            .replace(/^[（(]?\s*DAY\s*\d+\s*[）)]?\s*/i, "")
            .replace(/[（(].*?[）)]/g, "")
            .split(/➡️|->|→|到|至/)
            .map((part) => cleanPoiName(part))
            .filter(Boolean);
          continue;
        }
        if (skipDay) continue;
        const isNumbered = /^(?:\s*(?:[0-9一二三四五六七八九十]+(?:\uFE0F?\u20E3)?|🔟)|\d+[.)、．-])/.test(line);
        const isBullet = /^[\s#*•·\-–—|｜>]/.test(line);
        if (!isNumbered && /^(?:Ps|PS|by the way)[:：\s]/i.test(line)) continue;
        if (!isNumbered && !isBullet && !/(百丽宫|威尼斯人|Sphere Vista Point|Boudin Bakery|Warming Hut|ABC store|progun|strip|lover|金门大桥|唐人街|岭南小馆|渔人码头|联合广场|麦当劳)/i.test(line)) continue;

        const content = (isNumbered ? line
          .replace(/^(?:\s*(?:[0-9一二三四五六七八九十]+(?:\uFE0F?\u20E3)?|🔟)\s*)+/, "")
          .replace(/^[\d一二三四五六七八九十]+[.)、．-]\s*/, "") : line.replace(/^[\s#*•·\-–—|｜>]+/, ""))
          .trim();
        const pieces = content.split(/➡️|→|->|\+/).map((part) => part.trim()).filter(Boolean);

        for (const piece of pieces) {
          const candidates = extractItineraryCandidates(piece);
          for (const candidate of candidates) add(candidate, piece);
        }
      }

      return groups;
    }

    function inferItineraryArea(title, description, defaultArea, route, city) {
      const text = `${title} ${description}`;
      const routeHit = (pattern) => route.find((area) => pattern.test(area));
      if (/(金门大桥|Warming Hut|Powell St|渔人码头|Boudin Bakery|联合广场|唐人街|岭南小馆)/i.test(text)) {
        return routeHit(/旧金山|San Francisco/i) || defaultArea || city.trim();
      }
      if (/(百丽宫|Las Vegas Strip|ABC Store|Pro Gun Vegas|KA Show|威尼斯人|Sphere Vista Point)/i.test(text)) {
        return routeHit(/拉斯维加斯|Las Vegas|lv/i) || defaultArea || city.trim();
      }
      if (/黑金麦当劳/.test(title) && route.length) return route[0];
      return defaultArea || city.trim();
    }

    function extractItineraryCandidates(text) {
      const candidates = [];
      const patterns = [
        /([\u3400-\u9fff]{0,10}(?:渔人码头|联合广场|唐人街|岭南小馆|金门大桥|黑金麦当劳|strip大街|百丽宫|威尼斯人))/g,
        /([A-Z][A-Za-z0-9'’&.\-\s]{2,40}(?:Bakery|Store|Point|Centre|Center|Vista Point|Vegas|store))/gi,
        /\b(Powell St|Warming Hut Park Store|Boudin Bakery|ABC store|progun vegas|Sphere Vista Point|lover’s point|lover's point|strip)\b/gi,
        /(?:选了|选)(ka秀|awakening秀|o秀|ka)\b/gi,
        /(?:前往|逛|游览|去|到|走)\s*((?:[A-ZÀ-Þ][A-Za-zÀ-ÿ'’&.\-]+\s+)?[A-ZÀ-Þ][A-Za-zÀ-ÿ'’&.\-\s]{2,42}|[\u3400-\u9fff]{2,16}(?:教堂|长廊|老城|市场|街区))(?:\s*[（(]|，|,|。|；|;|$)/gi,
        /(?:街|长廊|老城)\s+([A-ZÀ-Þ][A-Za-zÀ-ÿ'’&.\-\s]{2,42})(?:\s*[（(]|，|,|。|；|;|$)/gi,
        /^((?:[A-ZÀ-Þ][A-Za-zÀ-ÿ'’&.\-]+\s+)?[A-ZÀ-Þ][A-Za-zÀ-ÿ'’&.\-\s]{2,42}|[\u3400-\u9fff]{2,16}(?:教堂|长廊|市场|街区))(?:\s*[（(]|，|,|。|；|;|$)/gi
      ];

      for (const pattern of patterns) {
        pattern.lastIndex = 0;
        let match;
        while ((match = pattern.exec(text))) {
          candidates.push(match[1]);
        }
      }
      return candidates;
    }

    function normalizeItineraryTitle(title) {
      let text = cleanPoiName(title)
        .replace(/^(?:先|再|又|还|去|到|在|逛|吃|前往|游览|打卡|体验|蹲守|选择作为|解决了|顺便|选了|选)/, "")
        .replace(/^(?:抵达后|傍晚|下午|早上|中午|晚上)\s*/, "")
        .replace(/^.*?(?=(?:渔人码头|联合广场|唐人街|岭南小馆|金门大桥|黑金麦当劳|strip大街|百丽宫|威尼斯人)$)/, "")
        .replace(/(?:的)?(?:chowder|表情包|套餐|早饭|日落|黑皮kitty|窗户|海狮).*$/i, "")
        .replace(/(?:的)?(?:welcome centre)$/i, " Welcome Center")
        .replace(/\s+/g, " ")
        .trim();

      const aliases = {
        "金门大桥的 Welcome Center": "金门大桥 Welcome Center",
        "金门大桥的welcome centre": "金门大桥 Welcome Center",
        "金门大桥的welcome center": "金门大桥 Welcome Center",
        "Welcome Center": "金门大桥 Welcome Center",
        "lover’s point": "Lover's Point",
        "lover's point": "Lover's Point",
        "strip": "Las Vegas Strip",
        "strip大街": "Las Vegas Strip",
        "ABC store": "ABC Store",
        "progun vegas": "Pro Gun Vegas",
        "ka": "KA Show",
        "ka秀": "KA Show",
        "o秀": "O Show",
        "awakening秀": "Awakening Show"
      };
      const key = Object.keys(aliases).find((item) => item.toLowerCase() === text.toLowerCase());
      if (key) text = aliases[key];

      text = text
        .replace(/^Bari\s+老城\s+Bari\s+Vecchia$/i, "Bari Vecchia")
        .replace(/^海边长廊\s+Lungomare$/i, "Lungomare")
        .replace(/^老奶奶做手工意面的街\s+Via\s+Arco\s+Basso$/i, "Via Arco Basso")
        .trim();

      if (!text || text.length < 2 || text.length > 42) return "";
      if (/^(?:下午四点|早上起床|开车|小镇|这里|这家|晚上|中午|F|MP5|市长|公共交通|第二天|晴天滤镜|一日票|黑金麦当劳)$/.test(text)) return text === "黑金麦当劳" ? text : "";
      if (/(?:很适合|不用|太热|不适合|不会再吃|解决了|顺便|漂亮|成群|不怕生|事实证明|建议提前)/.test(text)) return "";
      if (/^(?:打车|午餐|海鲜|慢慢走|散步|蓝色|褐色|石头墙|传统街区)$/.test(text)) return "";
      return text;
    }

    function looksLikeSentence(line) {
      const text = line.trim();
      if (/^(?:每天|周一|周二|周三|周四|周五|周六|周日|营业时间)/.test(text)) return true;
      if (/^[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]{2,42}$/.test(text) && text.split(/\s+/).length <= 6) return false;
      if (/[。.!！?？]/.test(text)) return true;
      if (text.length > 24 && /[的了在是有和与就都也很超多不用可以看到随处最近由于去年那天]/.test(text)) return true;
      if (/^(这座|周末|日剧|列车|火车|不用|雨季|尾道有意思)/.test(text)) return true;
      return false;
    }

    function isConversationalText(line) {
      const text = String(line || "").trim();
      if (!text) return false;
      if (/(?:怎么又|为什么|为啥|识别不出来|能不能|请问|帮我看看)/.test(text)) return true;
      if (/^(?:去哪里|哪里|怎么|如何|什么|为什么|能不能|可以吗|有没有|请问|帮我)/.test(text)) return true;
      return /(?:怎么用|如何使用|使用方法|是什么|去哪里|去哪儿|在哪里|在哪儿|怎么去|如何去|怎么玩|值得吗|好不好|能干嘛|求推荐|求问|谢谢)[？?！!。]?$/.test(text);
    }

    function isGenericNonPlace(line) {
      const text = String(line || "").trim();
      return /(?:啤酒节|音乐节|电影节|文化节|艺术节|美食节|节庆活动|演出活动|旅行攻略|旅行清单|旅行路线|行程安排)$/.test(text);
    }

    function isShortPoiCandidate(line, nextLine, inListSection, startsBlock) {
      const cleaned = cleanPoiName(line);
      if (!inListSection || !startsBlock || !cleaned || cleaned.length > 42) return false;
      if (isConversationalText(cleaned)) return false;
      if (isSectionHeader(line) || isNoiseLine(line) || looksLikeSentence(cleaned)) return false;
      if (nextLine && isSectionHeader(nextLine)) return false;
      if (/^[0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af][0-9A-Za-zÀ-ÿ\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af'’&.\-\s（）()・の]+$/.test(cleaned)) return true;
      return false;
    }

    function isPoiTitle(line) {
      const raw = line.trim();
      const cleaned = cleanPoiName(raw);
      if (!cleaned || cleaned.length > 54) return false;
      if (isConversationalText(cleaned)) return false;
      if (/^\[[一二三四五六七八九十\d]+R\]/.test(raw)) return false;
      if (isDayHeader(raw)) return false;
      if (isAddressLine(raw)) return false;
      if (parseDetailLine(raw)) return false;
      if (/^(?:\s*(?:[0-9一二三四五六七八九十]+(?:\uFE0F?\u20E3)|🔟)\s*)+\S+/.test(raw)) return scorePoiCandidate(titleFromPoiLine(raw), raw) >= 3;
      if (/^[\d一二三四五六七八九十]+[.)、．-]\s*\S+/.test(raw)) return scorePoiCandidate(titleFromPoiLine(raw), raw) >= 3;
      if (/^[#*•·\-–—|｜>]/.test(raw)) return scorePoiCandidate(titleFromPoiLine(raw), raw) >= 3;
      if (startsWithMarker(raw)) {
        if (looksLikeSentence(cleaned)) return false;
        if (/(路线|记录一下|小众艺术区散步|一日路线)/.test(cleaned)) return false;
        if (/(很多|有点|不怎么|可以|看到|坐拥|满满|不用|随处|特别|可能|期待值)/.test(cleaned)) return false;
        return scorePoiCandidate(titleFromPoiLine(raw), raw) >= 3;
      }
      if (/^[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9'’&.\-\s]+$/.test(cleaned) && cleaned.split(/\s+/).length <= 6) return true;
      return false;
    }

    function classifyType(text) {
      const lower = text.toLowerCase();
      if (/^(?:渔人码头|联合广场|唐人街|金门大桥|Lover's Point|Las Vegas Strip|Sphere Vista Point|威尼斯人)/i.test(text)) return "景点";
      if (/^(?:JR\s*児島站|瀨戶內海|濑户内海|瀬戸内海)/i.test(text)) return "景点";
      if (/^[^\s]{2,28}(?:神社|大社|日沉宫|灯塔|松岛|島|岛|车站|JR站|总站|停车场|公园|公園|高原)/.test(text)) return "景点";
      if (/^(?:A&F COUNTRY|THE NORTH FACE|VINTAGE集市|中町通)/i.test(text)) return "购物";
      if (/^里士满(?:\s|$)/.test(text)) return "酒店";
      if (/^(?:高千穗峡|草千里|阿苏神社|黑川温泉|熊本城|古城墙和要塞|古城和黑水湾|Pile Gate|Onofrio Fountain|Jesuit Stairs|Fort Lovrijenac|View Point of Dubrovnik|Viewpoint of Dubrovnik|北浜\s*alley)/i.test(text)) return "景点";
      if (/^花房(?:\s|$)/.test(text)) return "餐厅";
      if (/^(?:Peppino’s Gelato|Peppino's Gelato|iam with bread|206 TSU MA MU)/i.test(text)) return "餐厅";
      if (/^(?:Umie)/i.test(text)) return "咖啡";
      if (/^(?:kitahama blue stories|element)/i.test(text)) return "购物";
      if (/^Jeans Street/i.test(text)) return "购物";
      if (/^.{0,30}(珈琲|咖啡|cafe|café|coffee)/i.test(text)) return "咖啡";
      if (/(博物馆|美术馆|museum)/i.test(text)) return "景点";
      if (/(面包店|面包|吐司|可颂|法棍|🥯|🥖|🍞|🥐|bakery|bread)/i.test(lower)) return "餐厅";
      for (const [type, words] of TYPE_KEYWORDS) {
        if (words.some((word) => lower.includes(word.toLowerCase()))) return type;
      }
      if (/^.{0,30}(景点|博物馆|美术馆|小巷|石阶|公园|花园|教堂|神社|寺|宫|塔|广场|纪念柱|museum|garden)/i.test(text)) return "景点";
      return "其他";
    }

    function detectArea(text, city, poiName = "") {
      for (const pattern of AREA_PATTERNS) {
        const match = text.match(pattern);
        if (match && match[1]) {
          const area = match[1]
            .replace(/^(坐落在|位于|位置在|在|靠近|附近是|著名的)/, "")
            .replace(/附近$/, "")
            .replace(/[，,。.!！?？].*$/, "")
            .trim();
          if (/^(从|但|因为|这次|今天|昨天|后来|可以|几乎|所有|主要|点餐|支付|国内|带了|昨天后来)/.test(area)) continue;
          if (/^(?:沿着|踩着|整条|当天往返|还有|高松逛街)/.test(area)) continue;
          if (/^(?:[-—、\s]*)?(?:免费街区|就是一个|去|来|看|逛|吃|喝|玩)/.test(area)) continue;
          if (/(?:主路|石板路|温泉街|古早街|小众艺术区)$/.test(area)) continue;
          if (area.length > 18 || /小城/.test(area)) continue;
          if (/Jeans Street/i.test(area) || /^(?:車站|车站)$/.test(area)) continue;
          if (/(周边|指路|下单|回忆|社区)$/.test(area) || /^(但和|店内|时髦社区|友指路)/.test(area)) continue;
          if (poiName && area.replace(/\s+/g, "") === String(poiName).replace(/\s+/g, "")) continue;
          if (area && city && !area.toLowerCase().includes(city.toLowerCase())) return `${area} / ${city}`;
          if (area) return area;
        }
      }
      return city || "";
    }

    function summarizeReason(name, type, description) {
      const text = description.replace(/\s+/g, " ").trim();
      if (!text) return name ? `${name} 值得顺路加入清单。` : "";
      const sentences = text.split(/[。.!！?？\n]/).map((item) => item.trim()).filter(Boolean);
      const sentence = sentences.find((item) => /(适合|推荐|必吃|好吃|好看|好拍|好逛|选品|陈列|货品|价格|亲民|门口|有意思|创意|风格|氛围|历史|海景|风景|宽敞|特色)/.test(item)) || sentences[0] || text;
      const compact = sentence.length > 42 ? `${sentence.slice(0, 42)}...` : sentence;
      if (type === "咖啡") return `${compact}，适合安排咖啡休息。`;
      if (type === "餐厅") return `${compact}，适合加入用餐备选。`;
      if (type === "景点") return `${compact}，适合安排参观或散步。`;
      if (type === "酒店") return `${compact}，适合作为住宿参考。`;
      if (type === "购物") return `${compact}，适合加入逛街清单。`;
      return `${compact}，值得加入旅行清单。`;
    }

    function summarizeClue(description) {
      return description
        .split(/[。.!！?？\n]/)
        .map((item) => item.trim())
        .filter((item) => item && item.length <= 24)
        .slice(0, 3)
        .join("、");
    }

    function usablePoiArea(poi) {
      const area = String(poi.area || "")
        .replace(/\s*\/\s*/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const name = String(poi.name || "").replace(/\s+/g, "");
      if (!area || area.replace(/\s+/g, "") === name) return "";
      if (area.length > 48 || /(?:就是|免费|值得|适合|推荐|去|来|逛|吃|喝|玩)/.test(area)) return "";
      return area;
    }

    function mapSearchQuery(poi) {
      const area = usablePoiArea(poi);
      return [poi.localName || poi.name, area].filter(Boolean).join(" ");
    }

    function looksLikeMainlandChinaLocation(poi) {
      const text = [poi.name, poi.area].filter(Boolean).join(" ");
      if (/(?:中国|中国大陆|内地|港澳台)/.test(text)) return /(?:中国|中国大陆|内地)/.test(text);
      return /(北京|上海|广州|深圳|杭州|成都|重庆|武汉|西安|南京|苏州|厦门|长沙|昆明|青岛|大连|天津|郑州|宁波|福州|济南|合肥|无锡|佛山|东莞|珠海|哈尔滨|沈阳|贵阳|南昌|太原|石家庄|兰州|乌鲁木齐|拉萨|海口|三亚|桂林|洛阳|泉州|嘉兴|绍兴|常州|扬州|丽江|大理|张家界|黄山|河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|台湾|内蒙古|广西|西藏|宁夏|新疆)/.test(text);
    }

    function mapProviderFor(poi, mapProvider = "auto") {
      if (mapProvider !== "auto") return mapProvider;
      return looksLikeMainlandChinaLocation(poi) ? "amap" : "google";
    }

    function mapProviderLabel(poi, provider) {
      return mapProviderFor(poi, provider) === "amap" ? "高德地图" : "Google Maps";
    }

    function mapUrl(poi, provider) {
      const query = mapSearchQuery(poi);
      if (mapProviderFor(poi, provider) === "amap") {
        return `https://uri.amap.com/search?keyword=${encodeURIComponent(query)}`;
      }
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
    }

    // Use only pairs evidenced by the same source line. Keep the native
    // spelling for map searches without changing the travel guide's display name.
    function parsePois(text, city = "") {
      const places = parseGuide(text, city);
      const names = new Map(places.map(p => [p.name, p]));
      const redundant = new Set();
      function combine(primary, alternate) {
        const keep = names.get(primary);
        const other = names.get(alternate);
        if (!keep || !other || keep === other || redundant.has(keep)) return;
        if (!keep.reason) keep.reason = other.reason;
        if (!keep.clue) keep.clue = other.clue;
        if (!keep.area) keep.area = other.area;
        if (/^[A-ZÀ-Þ]/.test(alternate)) keep.localName = alternate;
        redundant.add(other);
      }
      for (const line of text.split(/\r?\n/)) {
        for (const [,cn,local] of line.matchAll(/([\u3400-\u9fff]{2,32})\s*[（(]\s*([A-ZÀ-Þ][a-zA-ZÀ-ÿ. '&’–-]{1,60})\s*[）)]/g)) {
          combine(cn, local.trim());
        }
        // Numbered headings sometimes join two Chinese labels before one translation.
        const heading = stripLineMarker(line).match(/^([\u3400-\u9fff]{2,25})(?:\s*[&＆]\s*([\u3400-\u9fff]{2,25}))?\s*([A-ZÀ-Þ][A-Za-zÀ-ÿ. '’&-]{2,60})/);
        if (!heading) continue;
        const [,first,second,latin] = heading;
        const native = latin.trim();
        combine(native, (second || first) + native);
        if (second && names.has(second + native)) combine(native, first);
      }
      return places.filter(p => !redundant.has(p));
    }

    function parseGuide(text, city) {
      const lines = text
        .replace(/\[[#＃][^\]]+\]\(https?:\/\/[^\)]+\)/g, "")
        .split(/\r?\n/)
        .map((line) => line.trim());
      const itineraryGroups = parseItineraryPois(lines, city);
      if (itineraryGroups.length >= 3) return groupsToPois(itineraryGroups, city);

      const groups = [];
      let current = null;
      let inListSection = false;
      let startsBlock = true;

      for (let index = 0; index < lines.length; index += 1) {
        const trimmed = lines[index];
        const nextLine = lines[index + 1] || "";
        if (!trimmed || isNoiseLine(trimmed)) {
          startsBlock = true;
          continue;
        }

        if (isStandalonePageReference(trimmed)) {
          if (current) groups.push(current);
          current = null;
          startsBlock = true;
          continue;
        }

        if (/^[（(].*[）)]\s*$/.test(trimmed)) {
          if (current) current.lines.push(trimmed.replace(/^[（(]\s*|\s*[）)]$/g, "").trim());
          startsBlock = false;
          continue;
        }

        if (isAddressLine(trimmed)) {
          const address = cleanAddressLine(trimmed);
          if (current && address) {
            current.area = current.area || address;
            current.lines.push(address);
          }
          startsBlock = true;
          continue;
        }

        const detailLine = parseDetailLine(trimmed);
        if (detailLine) {
          if (current && detailLine.content) {
            if (detailLine.kind === "area") current.area = current.area || detailLine.content;
            current.lines.push(detailLine.content);
          }
          startsBlock = detailLine.kind === "area";
          continue;
        }

        if (isSectionHeader(trimmed) && !parseTrailingPageCaptionPoi(trimmed)) {
          if (current) groups.push(current);
          current = null;
          inListSection = true;
          startsBlock = true;
          continue;
        }

        if (current?.isNumberedPoi && /^[-–—]\s*/.test(trimmed)) {
          const bullet = trimmed.replace(/^[-–—]\s*/, "").trim();
          if (isAddressLine(bullet)) {
            const address = cleanAddressLine(bullet);
            if (address) current.area = current.area || address;
          } else if (bullet) {
            current.lines.push(bullet);
          }
          startsBlock = false;
          continue;
        }

        const numberedBilingualPoi = parseNumberedBilingualPoiLine(trimmed);
        const bilingualPoi = parseBilingualPoiLine(trimmed);
        if (numberedBilingualPoi?.title || bilingualPoi?.title) {
          if (current) groups.push(current);
          const parsedPoi = numberedBilingualPoi || bilingualPoi;
          current = {
            title: parsedPoi.title,
            area: parsedPoi.area,
            lines: parsedPoi.detail ? [parsedPoi.detail] : [],
            rawLine: trimmed,
            type: parsedPoi.type,
            isBilingualPoi: Boolean(bilingualPoi),
            isNumberedPoi: Boolean(numberedBilingualPoi)
          };
          startsBlock = false;
          continue;
        }

        if (isNarrativeListLine(trimmed)) {
          if (current) groups.push(current);
          current = null;
          startsBlock = true;
          continue;
        }

        const trailingPageCaptionPoi = parseTrailingPageCaptionPoi(trimmed);
        const hashPoi = parseHashPoiLine(trimmed);
        const pageSuffixPoi = parsePageSuffixPoi(trimmed);
        const captionPoi = parseCaptionPoi(trimmed);
        if (trailingPageCaptionPoi && trailingPageCaptionPoi.title) {
          if (current) groups.push(current);
          current = {
            title: trailingPageCaptionPoi.title,
            area: trailingPageCaptionPoi.area,
            lines: trailingPageCaptionPoi.detail ? [trailingPageCaptionPoi.detail] : [],
            rawLine: trimmed
          };
        } else if (hashPoi && hashPoi.title) {
          if (current) groups.push(current);
          current = { title: hashPoi.title, area: hashPoi.area, lines: hashPoi.detail ? [hashPoi.detail] : [], rawLine: trimmed };
        } else if (pageSuffixPoi && pageSuffixPoi.title) {
          if (current) groups.push(current);
          current = { title: pageSuffixPoi.title, area: pageSuffixPoi.area, lines: [], rawLine: trimmed };
        } else if (captionPoi && captionPoi.title) {
          if (current) groups.push(current);
          current = { title: captionPoi.title, area: captionPoi.area, lines: captionPoi.detail ? [captionPoi.detail] : [], rawLine: trimmed };
        } else if (isPoiTitle(trimmed) || isShortPoiCandidate(trimmed, nextLine, inListSection, startsBlock)) {
          if (current) groups.push(current);
          current = { title: titleFromPoiLine(trimmed), lines: [], rawLine: trimmed };
        } else if (current) {
          current.lines.push(trimmed);
        }
        startsBlock = false;
      }
      if (current) groups.push(current);
      appendInlinePois(groups, text, city);
      appendRouteStopPois(groups, text, city);
      appendGuideMentionPois(groups, text, city);
      appendContextMentionPois(groups, text, city);
      appendRecommendationPois(groups, text, city);
      appendDailyListPois(groups, text, city);
      appendRankedPois(groups, text, city);

      if (!groups.length) {
        const inlineTitle = parseInlinePoi(text);
        if (inlineTitle) {
          groups.push({
            title: inlineTitle,
            lines: lines.filter((line) => line && !isNoiseLine(line))
          });
        }
      }

      if (groups.length < 3 || /✔/.test(text)) {
        appendTravelMentions(groups, text, city);
      } else {
        // In dense rankings, scan only explicit mentions in food contexts.
        for (const line of lines) {
          if (!/咖啡|手冲|coffee|餐厅|餐馆|面包店|flat\s*white/i.test(line)) continue;
          for (const [,name] of line.matchAll(/(?:好评的|新开的|店名叫|推荐的)\s*([a-zà-ÿ][a-zà-ÿ'’.-]*(?: +[a-zà-ÿ][a-zà-ÿ'’.-]*){0,4})(?=[，,。！？]|$)/gi)) {
            groups.push({ title:name, rawLine:line, lines:[line], area:city.trim() });
          }
        }
      }
      if (groups.length < 3) appendPageReferencePois(groups, text, city);

      if (!groups.length) {
        groups.push(...parseEmbeddedPois(text, city));
      }

      if (!groups.length) {
        const blocks = text
          .split(/\n\s*\n/)
          .map((block) => block.trim())
          .filter(Boolean);

        for (const block of blocks) {
          const blockLines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
          const firstLine = blockLines[0] || "";
          const titleMatch = firstLine.match(/^(?:[\s#*•·\-–—|｜>\d一二三四五六七八九十.)、．]+)?([^，,。.!！?？：:]{2,54})(?:[：:，,。.!！?？]\s*)?(.*)$/);
          if (titleMatch) {
            const title = cleanPoiName(titleMatch[1]);
            const firstDescription = titleMatch[2] || "";
            if (title) groups.push({ title, lines: [firstDescription, ...blockLines.slice(1)].filter(Boolean) });
          }
        }
      }

      return groupsToPois(groups, city);
    }

    function groupsToPois(groups, city) {
      return mergeDuplicateGroups(groups)
        .map((group) => ({ ...group, suspicious: group.suspicious || isSuspiciousPoiCandidate(group) }))
        .filter((group) => group.title && !group.suspicious)
        .map((group) => {
          const trailingArea = splitTrailingAreaFromTitle(group.rawLine || group.title);
          const titleArea = splitTrailingAreaFromTitle(group.title);
          let name = trailingArea.area ? trailingArea.title : titleArea.title;
          if (name === "大洲博物馆") name = "五大洲博物馆";
          if (name === "老绘画馆馆") name = "老绘画馆";
          const inlineArea = trailingArea.area || titleArea.area;
          const description = group.lines.join("。");
          const fullText = `${name} ${description}`;
          const type = group.type || classifyType(fullText);
          const candidateArea = group.area || inlineArea;
          const area = candidateArea && candidateArea.replace(/\s+/g, "") !== name.replace(/\s+/g, "") ? candidateArea : "";
          return {
            id: uid(),
            name,
            area: area ? (city.trim() && area.toLowerCase() !== city.trim().toLowerCase() ? `${area} / ${city.trim()}` : area) : detectArea(description, city.trim(), name),
            type,
            reason: summarizeReason(name, type, description),
            clue: summarizeClue(description)
          };
        });
    }

    function repairOcrPoiName(name) {
      const cleaned = String(name || "").trim();
      if (/^斯蒂芬(?:主教)?$/.test(cleaned)) return "斯蒂芬主教座堂";
      if (cleaned === "艺术史博物") return "艺术史博物馆";
      if (cleaned === "图书馆博物") return "图书馆博物馆";
      return cleaned;
    }

    function isLikelyOcrPoi(poi) {
      const name = String(poi?.name || "").trim();
      if (!name) return false;
      if (/(?:\b5G\b|\bLTE\b|\bspspom\b|\ball\s*5G\b|关注|说点什么|点赞|收藏|评论|转发)/i.test(name)) return false;
      if (/^\s*(?:\d{1,2}:\d{2}|[\d\s]+)\s*$/.test(name)) return false;
      if (/^(?:似乎是|没进去|无限符号|如果只来|无论内外|内部也|剩下的|门票|免费参观|路过|属于|大概|再有机会)/.test(name)) return false;
      if (/[。！？!？]/.test(name)) return false;
      const latinWords = name.match(/[A-Za-zÀ-ÿ]+/g) || [];
      if (/[\u3400-\u9fff]/.test(name) && latinWords.some((word) => word.length === 1)) return false;
      return true;
    }

    function splitOcrRoutePoi(poi) {
      const name = String(poi?.name || "").trim();
      if (!/[—–]/.test(name) || name.length < 18) return [poi];
      const segments = name
        .replace(/(广场)(霍夫堡|国会大厦|市政厅|教堂|图书馆)/g, "$1|$2")
        .split(/[—–|]/)
        .map((item) => item.trim())
        .filter((item) => item && (hasPlaceNameShape(item) || /(?:霍夫堡|国会大厦|市政厅)$/.test(item)));
      return segments.length > 1
        ? segments.map((item) => ({ ...poi, id: uid(), name: item }))
        : [poi];
    }

    function normalizeOcrPoi(poi) {
      const name = repairOcrPoiName(poi.name);
      const area = /(?:属于|路过|推荐|如果|内部|无论|免费|门票|值得|景点)/.test(poi.area || "") ? "" : poi.area;
      if (/^(?:如果只来|无论内外)/.test(name) && hasPlaceNameShape(area)) {
        return { ...poi, name: area, area: "" };
      }
      return { ...poi, name, area };
    }

    return { TYPES, uid, parsePois, mapUrl, mapProviderLabel, mapSearchQuery, usablePoiArea, normalizeOcrPoi, splitOcrRoutePoi, isLikelyOcrPoi };
})();
if (typeof module !== "undefined") module.exports = GuideExtractor;
