const { TYPES, uid, parsePois, mapSearchQuery, usablePoiArea, normalizeOcrPoi, splitOcrRoutePoi, isLikelyOcrPoi } = GuideExtractor;
const mapUrl = poi => GuideExtractor.mapUrl(poi, mapProvider);
const mapProviderLabel = poi => GuideExtractor.mapProviderLabel(poi, mapProvider);
    const STORAGE_KEY = "travel-poi-extractor-v1";
    const SAMPLE_TEXT = `🤍Partisan Café Artisanal
玛黑区的时髦人有一半都在这家咖啡店，时尚浓度超高。

🤍Cafe Verlet
1880年营业至今的百年咖啡馆，坐落在著名的Rue Saint-Honoré街，是巴黎最古老的自烘焙咖啡店之一。

🤍Motors Coffee
这家咖啡店的受众会比较年轻化，位置在Châtelet - Les Halles附近，是一间将机车元素、街头潮流完美融合的时尚咖啡馆。`;

    const sourceText = document.querySelector("#sourceText");
    const cityInput = document.querySelector("#cityInput");
    const mapProviderInput = document.querySelector("#mapProvider");
    const saveStatus = document.querySelector("#saveStatus");
    const imageOcrBtn = document.querySelector("#imageOcrBtn");
    const imageOcrInput = document.querySelector("#imageOcrInput");
    const ocrRetry = document.querySelector("#ocrRetry");
    const poiBody = document.querySelector("#poiBody");
    const poiCount = document.querySelector("#poiCount");
    const emptyState = document.querySelector("#emptyState");
    const emptyInitial = document.querySelector("#emptyInitial");
    const emptyNoMatch = document.querySelector("#emptyNoMatch");
    const tableWrap = document.querySelector("#tableWrap");
    const linkDrawer = document.querySelector("#linkDrawer");

    let pois = [];
    let hasFailedExtraction = false;
    let ocrScriptPromise = null;
    let ocrBusy = false;
    let lastOcrFiles = null;
    let mapProvider = "auto";

    const searchBox = document.querySelector("#searchBox");
    const category = document.querySelector("#category");
    const appendMode = document.querySelector("#appendMode");
    const notice = document.querySelector("#notice");
    const undo = document.querySelector("#undo");
    TYPES.forEach(type => category.add(new Option(typeLabel(type), type)));
    let timer;
    function feedback(message, previous) {
      clearTimeout(timer);
      notice.firstElementChild.textContent = message;
      notice.hidden = false;
      undo.hidden = !previous;
      undo.onclick = () => {
        if (ocrBusy) byId("cancelOcr").click();
        selected.clear();
        previous.selection.forEach(id => selected.add(id));
        pois = previous.pois;
        sourceText.value = previous.text;
        cityInput.value = previous.city;
        hasFailedExtraction = false;
        resetFilter();
        render();
        persist();
        feedback("已撤销");
      };
      timer = setTimeout(() => notice.hidden = true, previous ? 10000 : 3500);
    }
    function snapshot() {
      return { selection:[...selected], pois:structuredClone(pois), text:sourceText.value, city:cityInput.value };
    }
    function resetFilter() {
      searchBox.value = category.value = "";
    }
    function normalized(value) {
      return value.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
    }
    function matches(poi) {
      return (!category.value || poi.type === category.value) &&
        normalized([poi.name,poi.localName,poi.area,poi.reason].join(" ")).includes(normalized(searchBox.value));
    }
    // Preserve click order across filters. Hidden selections are counted explicitly.
    const selected = new Set();
    const byId = id => document.getElementById(id);
    const chooseAll = byId("chooseAll");
    const routeDialog = byId("routeDialog");
    let route = [];
    function selectedPlaces() {
      if (!selected.size) return pois.filter(p => matches(p) && p.name.trim());
      const lookup = new Map(pois.map(p => [p.id, p]));
      return Array.from(selected, id => lookup.get(id)).filter(p => p?.name.trim());
    }
    function updateSelection() {
      const valid = new Set(pois.filter(p => p.name.trim()).map(p => p.id));
      for (const id of selected) if (!valid.has(id)) selected.delete(id);
      const visible = pois.filter(p => valid.has(p.id) && matches(p));
      const count = selected.size;
      const here = visible.filter(p => selected.has(p.id)).length;
      const hidden = count - here;
      const filtering = !!(category.value || searchBox.value.trim());
      chooseAll.checked = here > 0 && here === visible.length;
      chooseAll.indeterminate = here > 0 && here < visible.length;
      chooseAll.disabled = !visible.length;
      byId("chooseLabel").hidden = !pois.length;
      byId("batch").hidden = !count;
      byId("scope").textContent = '已选 ' + count + (hidden ? '（含隐藏 ' + hidden + '）' : '');
      byId("walk").disabled = count < 2 || count > 5;
      byId("walk").textContent = byId("walk").disabled ? "步行路线（选 2–5 个）" : "步行路线 ↗";
      const scope = count ? "选中" : filtering ? "结果" : "全部";
      byId("copyLinksBtn").lastElementChild.textContent = "复制" + scope;
      byId("openAllBtn").lastElementChild.textContent = "打开" + scope;
      byId("csvBtn").lastElementChild.textContent = count ? "导出选中 CSV" : "导出 CSV";
      for (const id of ["csvBtn","copyLinksBtn","openAllBtn"]) {
        byId(id).disabled = !(count || visible.length);
        byId(id).hidden = !pois.length;
      }
      Array.from(poiBody.children).forEach((card,i) => {
        const box = card.querySelector(".pick");
        box.checked = selected.has(pois[i].id);
        box.disabled = !valid.has(pois[i].id);
        box.setAttribute("aria-label", "选择 " + pois[i].name);
      });
      linkDrawer.classList.add("hidden");
    }
    chooseAll.onchange = () => {
      for (const p of pois) if (matches(p) && p.name.trim()) {
        if (chooseAll.checked) selected.add(p.id);
        else selected.delete(p.id);
      }
      updateSelection();
    };
    byId("deselect").onclick = () => { selected.clear(); updateSelection(); };
    byId("deletePicked").onclick = () => {
      const items = selectedPlaces();
      const hidden = items.filter(p => !matches(p)).length;
      if (!items.length || !confirm("删除选中的 " + items.length + " 个地点" +
          (hidden ? "（含当前筛选外的 " + hidden + " 个）" : "") + "？")) return;
      const previous = snapshot();
      pois = pois.filter(p => !selected.has(p.id));
      selected.clear();
      render();
      persist();
      feedback("已删除 " + items.length + " 个地点",previous);
    };
    function moveStop(from,to) {
      if (from < 0 || from >= route.length || to < 0 || to >= route.length) return;
      route.splice(to,0,route.splice(from,1)[0]);
      drawRoute();
    }
    function drawRoute() {
      const list = byId("stops");
      list.replaceChildren();
      let dragging = -1;
      route.forEach((p,i) => {
        const row = document.createElement("li");
        row.draggable = true;
        row.ondragstart = e => { dragging = i; e.dataTransfer.setData("text/plain",p.name); };
        row.ondragover = e => e.preventDefault();
        row.ondrop = e => { e.preventDefault(); moveStop(dragging,i); };
        row.ondragend = () => dragging = -1;
        const name = document.createElement("span");
        name.textContent = (i === 0 ? "起点" : i === route.length-1 ? "终点" : "途经") + "　" + p.name;
        row.append(name);
        for (const delta of [-1,1]) {
          const btn = document.createElement("button");
          btn.textContent = delta < 0 ? "↑" : "↓";
          btn.setAttribute("aria-label", (delta < 0 ? "上移 " : "下移 ") + p.name);
          btn.disabled = !route[i + delta];
          btn.onclick = () => moveStop(i,i + delta);
          row.append(btn);
        }
        list.append(row);
      });
      const stops = route.map(mapSearchQuery);
      const url = new URL("https://www.google.com/maps/dir/");
      url.searchParams.set("api","1");
      url.searchParams.set("origin",stops.shift());
      url.searchParams.set("destination",stops.pop());
      url.searchParams.set("travelmode","walking");
      if (stops.length) url.searchParams.set("waypoints",stops.join("|"));
      const go = byId("goWalk");
      if (url.href.length > 2048) {
        go.removeAttribute("href");
        go.textContent = "路线链接过长，请缩短地点名称或减少途经点";
      } else {
        go.href = url.href;
        go.textContent = "在 Google Maps 打开 ↗";
      }
    }
    byId("walk").onclick = () => {
      route = selectedPlaces();
      if (route.length < 2 || route.length > 5) return;
      drawRoute();
      routeDialog.showModal();
    };
    byId("closeRoute").onclick = () => routeDialog.close();
    function applyFilter() {
      linkDrawer.classList.add("hidden");
      const filtering = !!(category.value || searchBox.value.trim());
      let count = 0;
      Array.from(poiBody.children).forEach((card, index) => {
        card.hidden = !matches(pois[index]);
        if (!card.hidden) {
          count++;
          card.querySelectorAll("textarea").forEach(fitReasonTextarea);
        }
      });
      poiCount.textContent = filtering ? count + " / " + pois.length : String(pois.length);
      document.querySelector("#filters").hidden = !pois.length;
      document.querySelector("#noResults").hidden = !pois.length || !!count;
      document.querySelector("#resetFilter").hidden = !filtering;
      document.querySelector("#mode").hidden = !pois.length;
      updateSelection();
    }
    searchBox.oninput = category.onchange = applyFilter;
    document.querySelector("#resetFilter").onclick = () => { resetFilter(); applyFilter(); };
    function showResults() {
      if (innerWidth <= 980) document.querySelector(".result-panel").scrollIntoView({block:"start"});
    }
    function typeLabel(type) {
      const labels = {
        "咖啡": "咖啡",
        "餐厅": "餐厅",
        "景点": "景点",
        "酒店": "酒店",
        "购物": "购物",
        "其他": "其他"
      };
      return labels[type] || type || "其他";
    }

    function updateResultSummary() {
      poiCount.textContent = String(pois.length);
    }

    new MutationObserver(() => {
      saveStatus.classList.toggle("live", !/^(已保存|已恢复|清单保存在)/.test(saveStatus.textContent));
    }).observe(saveStatus, {childList:true});
    window.addEventListener("resize", () => {
      poiBody.querySelectorAll("article:not([hidden]) textarea").forEach(fitReasonTextarea);
    });
    function fitReasonTextarea(textarea) {
      textarea.style.height = "0px";
      textarea.style.height = `${textarea.scrollHeight}px`;
    }

    function render() {
      poiBody.innerHTML = "";
      linkDrawer?.classList?.add?.("hidden");
      if (linkDrawer) linkDrawer.innerHTML = "";
      pois = pois.map((poi) => ({ clue: "", ...poi, area: usablePoiArea(poi) }));
      updateResultSummary();
      emptyState.classList.toggle("hidden", pois.length > 0);
      tableWrap.classList.toggle("hidden", pois.length === 0);
      emptyInitial.classList.toggle("hidden", hasFailedExtraction);
      emptyNoMatch.classList.toggle("hidden", !hasFailedExtraction);

      for (const poi of pois) {
        const card = document.createElement("article");
        card.className = "place-card";
        card.innerHTML = `
          <label class="place-icon"><input type="checkbox" class="pick"></label>
          <div class="place-main">
            <div class="place-head">
              <div class="place-name">
                <textarea data-field="name" aria-label="地点名称" rows="1">${escapeHtml(poi.name)}</textarea>
              </div>
              <div class="place-type">
                <select data-field="type" aria-label="类型">
                  ${TYPES.map((type) => `<option value="${type}" ${type === poi.type ? "selected" : ""}>${typeLabel(type)}</option>`).join("")}
                </select>
              </div>
            </div>

              <div class="place-meta">
                <div class="place-area">
                  <input placeholder="添加城市或区域" data-field="area" value="${escapeHtml(poi.area)}" aria-label="区域或城市">
                </div>
              </div>
            <textarea placeholder="添加推荐理由" data-field="reason" aria-label="推荐理由">${escapeHtml(poi.reason)}</textarea>
          </div>
          <div class="place-actions">
            <a class="btn map-link" href="${mapUrl(poi)}" target="_blank" rel="noopener"><span>${mapProviderLabel(poi)}</span><span aria-hidden="true">↗</span></a>
            <button class="btn light place-copy" type="button" title="复制" aria-label="复制">⧉</button>
            <button class="btn danger place-delete" type="button" title="删除" aria-label="删除">✕</button>
          </div>
        `;

        if (poi.localName) {
          const local = document.createElement("small");
          local.className = "local-name";
          local.textContent = poi.localName;
          card.querySelector(".place-meta").prepend(local);
        }
        const pick = card.querySelector(".pick");
        pick.onchange = event => {
          event.stopPropagation();
          if (pick.checked) selected.add(poi.id);
          else selected.delete(poi.id);
          updateSelection();
        };
        card.querySelectorAll("[data-field]").forEach((field) => {
          field.addEventListener("input", () => {
            poi[field.dataset.field] = field.value;
            if (field.dataset.field === "name") {
              delete poi.localName;
              card.querySelector(".local-name")?.remove();
              updateSelection();
            }
            if (field.dataset.field === "reason" || field.dataset.field === "name") fitReasonTextarea(field);
            card.querySelector(".map-link").href = mapUrl(poi);
            card.querySelector(".map-link span").textContent = mapProviderLabel(poi);
            linkDrawer.classList.add("hidden");
            notice.hidden = true;
            persist();
          });
        });

        card.querySelector(".place-copy").addEventListener("click", async () => {
          await copyText(`${poi.name}\n${mapUrl(poi)}`, "已复制该地点链接");
        });

        card.querySelector(".place-delete").addEventListener("click", () => {
          const previous = snapshot();
          pois = pois.filter((item) => item.id !== poi.id);
          feedback("已移除地点",previous);
          render();
          persist();
        });

        poiBody.appendChild(card);
        card.onchange = applyFilter;
      }
      applyFilter();
    }

    function escapeHtml(value) {
      return String(value || "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    }

    function openAllLinks() {
      const validPois = selectedPlaces();
      if (validPois.length > 5) { renderLinkDrawer(validPois); feedback("地点较多，请在清单中逐个打开"); return; }
      if (!validPois.length) {
        saveStatus.textContent = "暂无可打开链接";
        return;
      }

      let openedCount = 0;
      for (const poi of validPois) {
        const opened = window.open(mapUrl(poi), "_blank");
        if (opened) { opened.opener = null; openedCount += 1; }
      }

      if (openedCount === validPois.length) {
        saveStatus.textContent = `已打开 ${openedCount} 个地图标签`;
        return;
      }

      saveStatus.textContent = openedCount
        ? `已打开 ${openedCount} 个，其余可能被浏览器拦截`
        : "浏览器拦截了新标签，已生成链接清单";
      renderLinkDrawer(validPois);
    }

    function renderLinkDrawer(validPois) {
      const linksHtml = validPois.map((poi, index) => {
        const url = mapUrl(poi);
        return `
          <a class="bulk-map-link" href="${url}" target="_blank" rel="noopener">
            <span>${index + 1}</span>
            <span>
              <strong>${escapeHtml(poi.name)}</strong>
              <small>${escapeHtml(String(poi.area || "").replace(/\s*\/\s*/g, " ") || mapProviderLabel(poi))}</small>
            </span>
          </a>
        `;
      }).join("");

      if (!linkDrawer) {
        copyAllLinks();
        return;
      }

      linkDrawer.innerHTML = `
        <div class="link-drawer-head">
          <span>已生成 ${validPois.length} 个地图链接，逐个点击打开</span>
          <button class="link-drawer-close" type="button">收起</button>
        </div>
        ${linksHtml}
      `;
      linkDrawer.classList.remove("hidden");
      linkDrawer.querySelector(".link-drawer-close").addEventListener("click", () => {
        linkDrawer.classList.add("hidden");
        linkDrawer.innerHTML = "";
      });
      linkDrawer.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function persist() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
        text: sourceText.value,
        city: cityInput.value,
        mapProvider,
        pois
        }));
      } catch {
        saveStatus.textContent = "无法保存到浏览器，请导出 CSV 备份";
        return;
      }
      saveStatus.textContent = `已保存 ${new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`;
    }

    function extractPlaces(fromOcr = false, previous = snapshot(), demo = false, pages = [sourceText.value]) {
      const hasSource = Boolean(sourceText.value.trim());
      if (ocrBusy && !fromOcr) byId("cancelOcr").click();
      if (hasSource && !demo && !appendMode.checked && pois.length &&
          !confirm("替换已有的 " + pois.length + " 个地点？")) {
        sourceText.value = previous.text;
        return null;
      }
      let extracted = hasSource ? pages.flatMap(page => parsePois(page, cityInput.value)) : [];
      if (fromOcr === true) {
        extracted = extracted
          .map(normalizeOcrPoi)
          .flatMap(splitOcrRoutePoi)
          .filter(isLikelyOcrPoi);
      }
      if (extracted.length) {
        const append = !demo && appendMode.checked && pois.length;
        const keys = poi => [poi.name, poi.localName].filter(Boolean).map(name =>
          JSON.stringify([normalized(name), normalized(usablePoiArea(poi))]));
        const seen = new Set(append ? pois.flatMap(keys) : []);
        const fresh = extracted.filter(poi => {
          const variants = keys(poi);
          if (variants.some(key => seen.has(key))) return false;
          variants.forEach(key => seen.add(key));
          return true;
        });
        pois = append ? pois.concat(fresh) : fresh;
        if (!append) selected.clear();
        resetFilter();
        const skipped = extracted.length - fresh.length;
        feedback((append ? "新增 " : "提取 ") + fresh.length + " 个地点" + (skipped ? "，跳过 " + skipped + " 个重复地点" : ""), previous);
      } else {
        feedback(!hasSource ? "请先粘贴攻略" : pois.length ? "没有识别到新地点，已保留原清单" : "没有识别到地点，试试每行一个店名");
      }
      hasFailedExtraction = hasSource && !extracted.length && !pois.length;
      render();
      persist();
      if (extracted.length) showResults();
      return extracted;
    }

    function loadOcrEngine() {
      if (window.Tesseract) return Promise.resolve(window.Tesseract);
      if (ocrScriptPromise) return ocrScriptPromise;

      ocrScriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
        script.async = true;
        script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error("OCR 初始化失败"));
        script.onerror = () => reject(new Error("OCR 组件加载失败"));
        document.head.appendChild(script);
      });
      return ocrScriptPromise;
    }

    function cleanOcrText(text) {
      let cleaned = String(text || "").replace(/\r/g, "");
      for (let pass = 0; pass < 6; pass += 1) {
        const next = cleaned
          .replace(/([\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af])\s+([\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af])/g, "$1$2")
          .replace(/([\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af])\s+([，。！？；：、】【（）])/g, "$1$2")
          .replace(/([（(【])\s+/g, "$1")
          .replace(/\s+([）)】])/g, "$1");
        if (next === cleaned) break;
        cleaned = next;
      }

      return cleaned
        .split(/\n+/)
        .map((line) => line.replace(/\s{2,}/g, " ").trim())
        .filter((line) => line && !/(?:关注|说点什么|点赞|收藏|评论|转发|准备中|送达|\b5G\b|^\s*\d{1,2}:\d{2}\s*$)/i.test(line))
        .join("\n\n");
    }

    function inferOcrLanguage(text) {
      const value = String(text || "");
      const kanaCount = (value.match(/[ぁ-んァ-ン]/g) || []).length;
      const hangulCount = (value.match(/[가-힣]/g) || []).length;
      if (hangulCount >= 3) return "kor+eng";
      if (kanaCount >= 3) return "jpn+eng";
      return "chi_sim+eng";
    }

    async function prepareScreenshotForOcr(file) {
      const imageUrl = URL.createObjectURL(file);
      try {
        const image = await new Promise((resolve, reject) => {
          const element = new Image();
          element.onload = () => resolve(element);
          element.onerror = reject;
          element.src = imageUrl;
        });
        const sourceWidth = image.naturalWidth;
        const sourceHeight = image.naturalHeight;
        const sourcePixels = sourceWidth * sourceHeight;
        const scale = Math.min(1.45, Math.sqrt(6000000 / sourcePixels), 8192 / Math.max(sourceWidth, sourceHeight));
        const width = Math.round(sourceWidth * scale);
        const height = Math.round(sourceHeight * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0, sourceWidth, sourceHeight, 0, 0, width, height);

        const pixels = context.getImageData(0, 0, width, height);
        for (let index = 0; index < pixels.data.length; index += 4) {
          const luminance = pixels.data[index] * 0.299 + pixels.data[index + 1] * 0.587 + pixels.data[index + 2] * 0.114;
          const enhanced = Math.max(0, Math.min(255, (luminance - 128) * 1.18 + 128));
          pixels.data[index] = enhanced;
          pixels.data[index + 1] = enhanced;
          pixels.data[index + 2] = enhanced;
        }
        context.putImageData(pixels, 0, 0);

        return await new Promise((resolve, reject) => {
          canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("截图优化失败")), "image/png");
        });
      } finally {
        URL.revokeObjectURL(imageUrl);
      }
    }

    let currentBatch = null;
    byId("cancelOcr").onclick = () => {
      currentBatch = null;
      byId("ocrProgress").hidden = true;
      imageOcrBtn.disabled = ocrBusy = false;
      saveStatus.textContent = "已取消识别";
    };
    async function recognizeScreenshots(files, language = "auto") {
      if (!files.length) return;
      if (ocrBusy) { feedback("正在识别上一批截图，请稍后再粘贴"); return; }
      const batch = currentBatch = {};
      const priorText = sourceText.value;
      const priorCity = cityInput.value;
      const progress = byId("ocrText");
      const pages = [], failures = [];
      lastOcrFiles = files;
      ocrBusy = imageOcrBtn.disabled = true;
      byId("ocrProgress").hidden = false;
      ocrRetry.classList.add("hidden");
      let worker, activeLanguage, index = 0;
      const report = msg => {
        if (batch === currentBatch) progress.textContent = "截图 " + (index+1) + "/" + files.length + " · " + msg;
      };
      try {
        report("加载识别组件…");
        const engine = await loadOcrEngine();
        async function useLanguage(lang) {
          if (!worker) {
            worker = await engine.createWorker(lang,1,{logger: m => {
              if (m.status === "recognizing text") report(Math.round(m.progress * 100) + "%");
            }});
          } else if (activeLanguage !== lang) await worker.reinitialize(lang,1);
          activeLanguage = lang;
          await worker.setParameters({tessedit_pageseg_mode:engine.PSM?.SINGLE_BLOCK || 6});
        }
        for (; index < files.length; index++) {
          if (currentBatch !== batch) return;
          try {
            report("准备识别…");
            const image = await prepareScreenshotForOcr(files[index]);
            if (currentBatch !== batch) return;
            await useLanguage(language === "auto" ? "chi_sim+eng" : language);
            if (currentBatch !== batch) return;
            let {data} = await worker.recognize(image);
            const inferred = inferOcrLanguage(data?.text);
            if (language === "auto" && inferred !== activeLanguage) {
              await useLanguage(inferred);
              ({data} = await worker.recognize(image));
            }
            const text = cleanOcrText(data?.text);
            if (text) pages.push(text);
            else failures.push(index+1);
          } catch (error) {
            failures.push(index+1);
            console.warn("截图识别失败",index+1,error);
            if (worker) await worker.terminate().catch(() => {});
            worker = null;
          }
        }
        if (currentBatch !== batch) return;
        if (sourceText.value !== priorText || cityInput.value !== priorCity) {
          feedback("内容已更改，未覆盖当前攻略"); return;
        }
        if (!pages.length) { feedback("未读到文字，请检查图片或切换语言重试"); return; }
        const previous = snapshot();
        sourceText.value = pages.join("\n\n");
        if (!extractPlaces(true, previous, false, pages)) return;
        saveStatus.textContent = "已识别 " + pages.length + " 张截图";
        if (failures.length) {
          const warning = "第 " + failures.join("、") + " 张未识别";
          saveStatus.textContent += "，" + warning;
          notice.firstElementChild.textContent += " · " + warning;
        }
      } catch (error) {
        if (currentBatch === batch) {
          ocrScriptPromise = null;
          feedback("无法完成识别，请检查网络后重试");
        }
      } finally {
        if (currentBatch === batch) {
          currentBatch = null;
          imageOcrBtn.disabled = ocrBusy = false;
          byId("ocrProgress").hidden = true;
          ocrRetry.classList.remove("hidden");
        }
        if (worker) await worker.terminate().catch(() => {});
      }
    }
    document.addEventListener("paste", event => {
      const images = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith("image/"));
      if (!images.length) return;
      event.preventDefault();
      recognizeScreenshots(images);
    });
    function loadSaved() {
      let saved;
      try { saved = localStorage.getItem(STORAGE_KEY); }
      catch { saveStatus.textContent = "浏览器存储不可用"; return; }
      if (!saved) return;
      try {
        const data = JSON.parse(saved);
        sourceText.value = data.text || "";
        cityInput.value = data.city || "";
        mapProvider = ["auto", "amap", "google"].includes(data.mapProvider) ? data.mapProvider : "auto";
        mapProviderInput.value = mapProvider;
        pois = Array.isArray(data.pois) ? data.pois.map((poi) => ({ clue: "", ...poi })) : [];
        render();
        saveStatus.textContent = "已恢复上次内容";
      } catch {
        saveStatus.textContent = "上次保存的内容无法读取";
      }
    }

    function addBlankPoi() {
      const city = cityInput.value.trim();
      notice.hidden = true;
      resetFilter();
      pois.push({
        id: uid(),
        name: "",
        area: city,
        type: "其他",
        reason: "",
        clue: ""
      });
      render();
      persist();
      poiBody.lastElementChild.querySelector('[data-field="name"]').focus();
    }

    function downloadCsv() {
      const headers = ["POI 名称", "城市/区域", "类型", "推荐理由", "原文线索", "地图链接"];
      if (!selectedPlaces().length) return;
      const rows = selectedPlaces().map((poi) => [poi.name, poi.area, poi.type, poi.reason, poi.clue, mapUrl(poi)]);
      const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
      const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `travel-poi-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }

    function csvCell(value) {
      return `"${String(value || "").replaceAll('"', '""')}"`;
    }

    async function copyAllLinks() {
      const validPois = selectedPlaces();
      const text = validPois
        .map((poi, index) => `${index + 1}. ${poi.name}\n${mapUrl(poi)}`)
        .join("\n\n");

      if (!text) {
        saveStatus.textContent = "暂无可复制链接";
        return;
      }

      await copyText(text, `已复制 ${validPois.length} 个链接`);
    }

    async function copyText(text, successMessage) {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
        } else {
          const textarea = document.createElement("textarea");
          textarea.value = text;
          textarea.setAttribute("readonly", "");
          textarea.style.position = "fixed";
          textarea.style.top = "-1000px";
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand("copy");
          textarea.remove();
        }
        saveStatus.textContent = successMessage;
      } catch {
        saveStatus.textContent = "复制失败，请逐个打开链接";
      }
    }

    document.querySelector("#extractBtn").addEventListener("click", () => extractPlaces());
    sourceText.addEventListener("keydown", event => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        extractPlaces();
      }
    });
    document.querySelector("#demo").onclick = () => document.querySelector("#sampleBtn").click();

    imageOcrBtn.addEventListener("click", () => imageOcrInput.click());
    imageOcrInput.addEventListener("change", () => {
      const files = Array.from(imageOcrInput.files);
      imageOcrInput.value = "";
      recognizeScreenshots(files);
    });
    ocrRetry.addEventListener("click", (event) => {
      const language = event.target.closest("[data-ocr-language]")?.dataset.ocrLanguage;
      if (language && lastOcrFiles) recognizeScreenshots(lastOcrFiles, language);
    });

    document.querySelector("#sampleBtn").addEventListener("click", () => {
      if ((pois.length || sourceText.value.trim()) && !confirm("用巴黎示例替换当前攻略和清单？")) return;
      const previous = snapshot();
      if (ocrBusy) byId("cancelOcr").click();
      lastOcrFiles = null;
      ocrRetry.classList.add("hidden");
      sourceText.value = SAMPLE_TEXT;
      cityInput.value = "Paris";
      extractPlaces(false,previous,true);
    });

    document.querySelector("#addBtn").addEventListener("click", addBlankPoi);
    document.querySelector("#emptySampleBtn").addEventListener("click", () => document.querySelector("#sampleBtn").click());
    document.querySelector("#emptyAddBtn").addEventListener("click", addBlankPoi);
    document.querySelector("#csvBtn").addEventListener("click", downloadCsv);
    document.querySelector("#copyLinksBtn").addEventListener("click", copyAllLinks);

    document.querySelector("#clearBtn").addEventListener("click", () => {
      const previous = snapshot();
      resetFilter();
      feedback("已清空攻略和地点",previous);
      sourceText.value = "";
      cityInput.value = "";
      pois = [];
      hasFailedExtraction = false;
      if (ocrBusy) byId("cancelOcr").click();
      lastOcrFiles = null;
      ocrRetry.classList.add("hidden");
      try { localStorage.removeItem(STORAGE_KEY); } catch { /* session only */ }
      render();
      saveStatus.textContent = "已清空";
    });

    document.querySelector("#openAllBtn").addEventListener("click", openAllLinks);

    sourceText.addEventListener("input", () => {
      hasFailedExtraction = false;
      emptyInitial.classList.remove("hidden");
      emptyNoMatch.classList.add("hidden");
      notice.hidden = true;
      persist();
    });
    cityInput.addEventListener("input", () => {
      notice.hidden = true;
      persist();
    });

    mapProviderInput.addEventListener("change", () => {
      mapProvider = mapProviderInput.value;
      render();
      persist();
      saveStatus.textContent = mapProvider === "auto" ? "已启用智能地图选择" : `已切换为${mapProvider === "amap" ? "高德地图" : "Google Maps"}`;
    });

    loadSaved();
    render();
