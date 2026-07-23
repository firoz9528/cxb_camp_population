(function () {
  "use strict";

  /* =================================================================
     CONFIG
     ------------------------------------------------------------
     This is the ONLY section you should need to edit for day-to-day
     changes (titles, colors, which number the map shades by, the
     text in the Introduction panel, etc). Everything below CONFIG
     reads these values — you shouldn't need to touch the rest of
     the file unless you're changing how the dashboard *works*.
  ================================================================= */
  const CONFIG = {
    // ---- text shown in the header ----
    appTitle: "Camp Population Dashboard",
    appSubtitle: "Bangladesh — Cox's Bazar Refugee Camps",
    orgInitials: "GIS",       // shown inside the round logo badge, top-left
    snapshotDate: "30 June 2026",

    // ---- the map ----
    mapTitle: "Block boundary map",
    // Which number the map's color shading (choropleth) represents.
    // Must be one of: "individuals" | "families" | "female" | "male"
    mapMetric: "individuals",

    // Show the camp-level outline (from rohingya_camp_boundary.json) as a
    // dashed/dotted line on top of the block polygons, so you can see
    // where one camp ends and the next begins. Turn off by setting to false.
    showCampOutline: true,
    campOutlineStyle: {
      color: "#232C39",     // outline color
      weight: 1.6,           // line thickness in pixels
      dashArray: "2,5",      // "2,5" = a small dot, then a 5px gap (dotted look).
                              // Use "6,4" for a longer dashed look instead.
      fillOpacity: 0,        // camps are unfilled — only the outline shows
    },

    // camp / block name labels drawn directly on the map
    showCampLabelsAlways: true,           // camp names, visible when zoomed out
    showBlockLabelsWhenCampSelected: true, // block names, visible once you pick a camp

    // choropleth color ramp, low value -> high value (7 steps).
    // Add/remove colors here if you change the number of legend buckets.
    ramp: ["#EDE7D5", "#CFE0D6", "#A9C9B9", "#7FAF9B", "#4E8E79", "#2F6F63", "#1F4D44"],

    // ---- theme colors ----
    // Changing a color here updates it everywhere in the dashboard (it's
    // written into the page's CSS variables on load — see below).
    colors: {
      "--teal": "#2F6F63",
      "--teal-deep": "#1F4D44",
      "--brick": "#B5442E",
      "--header-outer": "#000000",  // outer header bar color (solid black)
      "--header-bg": "transparent", // header "chip" background — none
    },

    // ---- Site info card (left sidebar) ----
    // Camp area can be shown in acres or square kilometers.
    // Change to "acres" if your audience thinks in acres instead.
    areaUnit: "sqkm", // "sqkm" | "acres"

    // ---- Introduction panel (left sidebar, bottom) ----
    introduction: {
      title: "Introduction",
      html: `
        <p>This dashboard presents block-level population figures across the Cox's Bazar
        refugee camps, built from the camp/block boundary files joined to the
        latest UNHCR population factsheet.</p>
        <p>Use <b>Select location</b> to focus on a single camp or block. The map,
        charts, KPI panel, and population table all update together.</p>
      `,
      notesTitle: "Notes",
      notes: [
        "Boundaries source: <span class='stat-hl'>rohingya_camp_boundary.json</span> (camp outline) and <span class='stat-hl'>rohingya_block_boundary.json</span> (block polygons).",
        "Population source: <span class='stat-hl'>unhcr_population_data.csv</span>, 30 June 2026 snapshot.",
        "A small number of block/cluster records have no mapped boundary — included in KPIs, charts, and the register, excluded from the map.",
      ],
    },

    // ---- "About this data" panel (left sidebar, below Introduction) ----
    about: {
      title: "About this data",
      html: `
        <p>Figures are aggregated from block-level submissions. Families = registered
        households; individuals = total registered persons. Age bands follow the
        standard 5-year breakdown (&lt;1, 2–4, 5–9 … 55–59, 60+).</p>
        <p>Site metrics (area, centroid) are read directly from the camp boundary file.
        Perimeter is computed client-side with a geodesic (haversine) calculation over
        the camp outline, since the file's stored length is a flat-projection value.</p>
      `,
    },

    // ---- external data sources ----
    // Nothing is embedded in this HTML file. Every KPI value, chart, and
    // map shape is fetched live from these three files, which must sit in
    // the SAME FOLDER as this dashboard.html. Rename a file below if you
    // give your data files different names.
    dataSources: {
      campBoundary: "./rohingya_camp_boundary.json",
      blockBoundary: "./rohingya_block_boundary.json",
      population: "./unhcr_population_data.csv",
    },
  };

  // apply configurable color theme
  Object.entries(CONFIG.colors).forEach(([k, v]) => document.documentElement.style.setProperty(k, v));
  document.getElementById("appTitle").textContent = CONFIG.appTitle;
  document.getElementById("appSubtitle").textContent = CONFIG.appSubtitle;
  document.getElementById("orgLogo").textContent = CONFIG.orgInitials;
  document.getElementById("snapshotDate").textContent = CONFIG.snapshotDate;
  document.getElementById("mapTitle").textContent = CONFIG.mapTitle;

  function renderReadme(target, cfg, showOwnTitle) {
    let html = showOwnTitle ? `<h3>${cfg.title}</h3>${cfg.html}` : cfg.html;
    if (cfg.notes) {
      html += `<h3>${cfg.notesTitle || "Notes"}</h3><ul>${cfg.notes.map((n) => `<li>${n}</li>`).join("")}</ul>`;
    }
    target.innerHTML = html;
  }
  document.getElementById("readmeTitle").textContent = CONFIG.introduction.title;
  renderReadme(document.getElementById("readmeBody"), CONFIG.introduction, false);
  //renderReadme(document.getElementById("readme2Body"), CONFIG.about, true);

  /* =================================================================
     DATA LOADING — everything below is fetched live from the three
     external files named in CONFIG.dataSources. Nothing is embedded.
  ================================================================= */
  const normCamp = (s) => (s || "").replace("*", "").trim();
  const AGE_LABELS = ["<1y","2-4y","5-9y","10-14y","15-18y","19-24y","25-29y","30-34y","35-39y","40-44y","45-49y","50-54y","55-59y","60+"];

  // age-band CSV column pairs -> {label, femaleCol, maleCol}
  const AGE_COLS = [
    ["<1y_infant_female", "<1y_infant_male", "<1y"],
    ["2-4y_children_female", "2-4y_children_male", "2-4y"],
    ["5-9y_children_female", "5-9y_children_male", "5-9y"],
    ["10-14y_children_female", "10-14y_children_male", "10-14y"],
    ["15-18y_female", "15-18y_male", "15-18y"],
    ["19-24y_adult_female", "19-24y_adult_male", "19-24y"],
    ["25-29y_adult_female", "25-29y_adult_male", "25-29y"],
    ["30-34y_adult_female", "30-34y_adult_male", "30-34y"],
    ["35-39y_adult_female", "35-39y_adult_male", "35-39y"],
    ["40-44y_adult_female", "40-44y_adult_male", "40-44y"],
    ["45-49y_adult_female", "45-49y_adult_male", "45-49y"],
    ["50-54y_adult_female", "50-54y_adult_male", "50-54y"],
    ["55-59y_adult_female", "55-59y_adult_male", "55-59y"],
    [">59_elderly_female", ">59_elderly_male", "60+"],
  ];

  // ---- tiny quote-aware CSV parser (no external dependency) ----
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // strip BOM
    const rows = [];
    let field = "", row = [], inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false; }
        else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else if (c === "\r") { /* skip */ }
      else field += c;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0] !== ""));
  }

  function csvToPop(text) {
    const rows = parseCSV(text);
    const header = rows[0];
    const idx = {};
    header.forEach((h, i) => (idx[h] = i));
    return rows.slice(1).map((r) => {
      const num = (col) => parseInt(r[idx[col]], 10) || 0;
      const ages = {};
      let female = 0, male = 0;
      AGE_COLS.forEach(([fCol, mCol, label]) => {
        const f = num(fCol), m = num(mCol);
        ages[label] = { f, m };
        female += f; male += m;
      });
      return {
        camp: normCamp(r[idx["camp"]]),
        block: r[idx["block"]],
        block_ssid: r[idx["block_ssid"]],
        families: num("families"),
        individuals: num("individuals"),
        female, male, ages,
      };
    });
  }

  // ---- rohingya_camp_boundary.json stores its geometry in Web Mercator
  // (EPSG:3857) even though block_boundary.json is already WGS84 — reproject
  // camp geometry coordinates before using them for any distance calculation.
  function mercatorToWGS84([x, y]) {
    const R = 6378137;
    const lon = (x / R) * (180 / Math.PI);
    const lat = (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI);
    return [lon, lat];
  }
  function reprojectGeometry(geom) {
    const mapRing = (ring) => ring.map(mercatorToWGS84);
    if (geom.type === "Polygon") return { type: "Polygon", coordinates: geom.coordinates.map(mapRing) };
    if (geom.type === "MultiPolygon") return { type: "MultiPolygon", coordinates: geom.coordinates.map((poly) => poly.map(mapRing)) };
    return geom;
  }

  // ---- geodesic (haversine) perimeter for a Polygon/MultiPolygon ----
  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371000, toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  function ringPerimeter(ring) {
    let d = 0;
    for (let i = 0; i < ring.length - 1; i++) d += haversine(ring[i][1], ring[i][0], ring[i + 1][1], ring[i + 1][0]);
    return d;
  }
  function geometryPerimeter(geom) {
    if (!geom) return 0;
    if (geom.type === "Polygon") return ringPerimeter(geom.coordinates[0]);
    if (geom.type === "MultiPolygon") return geom.coordinates.reduce((s, poly) => s + ringPerimeter(poly[0]), 0);
    return 0;
  }

  async function fetchJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    return res.json();
  }
  async function fetchText(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    return res.text();
  }

  function showLoadError(err) {
    document.getElementById("loadTitle").textContent = "Couldn't load the data files";
    document.getElementById("loadMsg").innerHTML = `
      <p style="margin:0 0 10px;">${(err && err.message) || err}</p>
      <p style="margin:0 0 10px;">This usually happens when the HTML file is opened directly
      (<code>file://…</code>) — browsers block a page from fetching local files that way.</p>
      <p style="margin:0 0 6px; font-weight:600;">Fix: serve the folder instead of double-clicking the file.</p>
      <p style="margin:0; font-family:'IBM Plex Mono',monospace; background:#EDE9DC; padding:8px 10px; border-radius:6px;">
        cd path\\to\\folder<br>python -m http.server 8000
      </p>
      <p style="margin:8px 0 0;">Then open <code>http://localhost:8000/dashboard.html</code>.
      Make sure <code>rohingya_camp_boundary.json</code>, <code>rohingya_block_boundary.json</code>
      and <code>unhcr_population_data.csv</code> are in the same folder as this HTML file.</p>`;
  }

  // ---- unit conversion helpers (used by the Site Info card) ----
  const ACRES_PER_SQM = 1 / 4046.8564224;
  function acresToConfiguredUnit(acres) {
    if (acres === null || acres === undefined) return null;
    if (CONFIG.areaUnit === "sqkm") return acres * 0.00404686; // 1 acre = 0.00404686 km²
    return acres; // "acres"
  }
  function areaUnitLabel() {
    return CONFIG.areaUnit === "sqkm" ? "Camp area (sq. km)" : "Camp area (acres)";
  }

  async function boot() {
  let GEO, POP, SITE, ALL_CAMPS, CAMP_OUTLINE_GEO;
  try {
    const [campRaw, blockRaw, popText] = await Promise.all([
      fetchJSON(CONFIG.dataSources.campBoundary),
      fetchJSON(CONFIG.dataSources.blockBoundary),
      fetchText(CONFIG.dataSources.population),
    ]);

    POP = csvToPop(popText);
    ALL_CAMPS = Array.from(new Set(POP.map((r) => r.camp))).sort();

    // rohingya_camp_boundary.json's geometry is in Web Mercator — reproject
    // every camp polygon to WGS84 once here, so it can be (a) drawn as the
    // dashed outline layer on the map and (b) used for the perimeter calc.
    CAMP_OUTLINE_GEO = {
      type: "FeatureCollection",
      features: campRaw.features.map((f) => ({
        type: "Feature",
        properties: { campname: normCamp(f.properties.campname) },
        geometry: reprojectGeometry(f.geometry),
      })),
    };

    // ---- block-level GEO, normalized to the property names the rest of the app expects
    GEO = {
      type: "FeatureCollection",
      features: blockRaw.features.map((f) => {
        const p = f.properties;
        return {
          type: "Feature",
          properties: {
            block_ssid: p.BlockSSID,
            blockname: p.BlockName,
            blocklabel: p.BlockLabel,
            campssid: p.CampSSID,
            campname: normCamp(p.CampName_1),
            upazila: p.Upazila,
          },
          geometry: f.geometry,
        };
      }),
    };
    const popBySsid = {};
    POP.forEach((r) => (popBySsid[r.block_ssid] = r));
    // small resilience fix: a handful of SSIDs use "CXB_" in one file and
    // "CXB-" in the other (a typo somewhere upstream) — try the alternate
    // form before giving up, so those blocks don't show as "no data" for
    // no good reason.
    function lookupPop(ssid) {
      if (popBySsid[ssid]) return popBySsid[ssid];
      const alt = ssid.startsWith("CXB_") ? ssid.replace("CXB_", "CXB-") : ssid.replace("CXB-", "CXB_");
      return popBySsid[alt];
    }
    GEO.features.forEach((f) => {
      const r = lookupPop(f.properties.block_ssid);
      if (r) Object.assign(f.properties, { individuals: r.individuals, families: r.families, female: r.female, male: r.male });
    });

    // ---- camp-level SITE info, read directly from the camp boundary file
    // (area + centroid come straight from the file; perimeter is recomputed
    // geodesically since the file's stored length is a flat-projection value)
    const campPopAgg = {};
    POP.forEach((r) => {
      const d = campPopAgg[r.camp] || (campPopAgg[r.camp] = { families: 0, individuals: 0, female: 0, male: 0, n: 0 });
      d.families += r.families; d.individuals += r.individuals; d.female += r.female; d.male += r.male; d.n += 1;
    });
    const blockCountByCamp = {};
    GEO.features.forEach((f) => { const c = f.properties.campname; blockCountByCamp[c] = (blockCountByCamp[c] || 0) + 1; });

    SITE = {};
    campRaw.features.forEach((f) => {
      const p = f.properties;
      const camp = normCamp(p.campname);
      const agg = campPopAgg[camp] || { families: 0, individuals: 0, female: 0, male: 0, n: 0 };
      const areaAcres = p.areaacres;
      const density = areaAcres && agg.individuals ? Math.round(((areaAcres * 4046.8564224) / agg.individuals) * 100) / 100 : null;
      SITE[camp] = {
        upazila: p.upazila, district: p.district,
        area_acres: areaAcres ? Math.round(areaAcres * 100) / 100 : null,
        perimeter_m: Math.round(geometryPerimeter(reprojectGeometry(f.geometry)) * 10) / 10,
        n_blocks: blockCountByCamp[camp] || agg.n,
        centroid_lat: p.centroidy, centroid_lon: p.centroidx,
        families: agg.families, individuals: agg.individuals, female: agg.female, male: agg.male,
        density_sqm_per_person: density,
      };
    });
    // camps present in population data but with no boundary geometry (e.g. Bhasan Char)
    ALL_CAMPS.forEach((camp) => {
      if (SITE[camp]) return;
      const agg = campPopAgg[camp];
      SITE[camp] = {
        upazila: null, district: null, area_acres: null, perimeter_m: null,
        n_blocks: agg.n, centroid_lat: null, centroid_lon: null,
        families: agg.families, individuals: agg.individuals, female: agg.female, male: agg.male,
        density_sqm_per_person: null,
      };
    });
    const totalArea = Object.values(SITE).reduce((s, v) => s + (v.area_acres || 0), 0);
    const totalInd = POP.reduce((s, r) => s + r.individuals, 0);
    SITE["__ALL__"] = {
      upazila: Array.from(new Set(Object.values(SITE).map((v) => v.upazila).filter(Boolean))).join(" / "),
      district: "Cox's Bazar",
      area_acres: Math.round(totalArea * 100) / 100,
      perimeter_m: null,
      n_blocks: GEO.features.length,
      centroid_lat: 21.05, centroid_lon: 92.18,
      families: POP.reduce((s, r) => s + r.families, 0),
      individuals: totalInd,
      female: POP.reduce((s, r) => s + r.female, 0),
      male: POP.reduce((s, r) => s + r.male, 0),
      density_sqm_per_person: totalInd ? Math.round(((totalArea * 4046.8564224) / totalInd) * 100) / 100 : null,
    };
  } catch (err) {
    showLoadError(err);
    return;
  }
  document.getElementById("loadOverlay").remove();

  const COLOR = { ink: "#232C39", inkSoft: "#5B6472", teal: "#2F6F63", brick: "#B5442E", panel: "#FAF7EF" };
  const RAMP = CONFIG.ramp;
  const fmt = (n) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US"));

  /* ---------------------------------------------------------------
     State
  --------------------------------------------------------------- */
  const state = { camp: "", block: "", sortKey: "individuals", sortDir: "desc", activeSsid: null };

  function rowsForCamp(camp) {
    return camp ? POP.filter((r) => r.camp === camp) : POP;
  }
  function filteredRows() {
    let rows = rowsForCamp(state.camp);
    if (state.block) rows = rows.filter((r) => r.block_ssid === state.block);
    return rows;
  }

  function aggregate(rows) {
    const totals = { families: 0, individuals: 0, female: 0, male: 0 };
    const ageTotals = {};
    AGE_LABELS.forEach((l) => (ageTotals[l] = { f: 0, m: 0 }));
    rows.forEach((r) => {
      totals.families += r.families; totals.individuals += r.individuals;
      totals.female += r.female; totals.male += r.male;
      AGE_LABELS.forEach((l) => { ageTotals[l].f += r.ages[l].f; ageTotals[l].m += r.ages[l].m; });
    });
    return { totals, ageTotals };
  }

  // ---- map choropleth classification: "natural breaks" (Jenks), not
  // quantiles. Jenks groups values so that similar values fall in the
  // same class and the gaps *between* classes are as large as possible —
  // the standard "natural breaks" method used in GIS tools. The raw
  // break values are then rounded to clean round numbers so the legend
  // reads e.g. "3,500" instead of "3,481.7".
  function jenksBreaks(values, numClasses) {
    const data = values.filter((v) => v > 0).slice().sort((a, b) => a - b);
    const n = data.length;
    if (n <= numClasses) return data.slice(0, -1);

    // standard Jenks dynamic-programming implementation
    const lowerClassLimits = Array.from({ length: n + 1 }, () => new Array(numClasses + 1).fill(0));
    const varianceCombinations = Array.from({ length: n + 1 }, () => new Array(numClasses + 1).fill(Infinity));
    for (let i = 1; i <= numClasses; i++) {
      lowerClassLimits[1][i] = 1;
      varianceCombinations[1][i] = 0;
    }
    for (let l = 2; l <= n; l++) {
      let sum = 0, sumSquares = 0, w = 0, variance = 0;
      for (let m = 1; m <= l; m++) {
        const lowerClassLimit = l - m + 1;
        const val = data[lowerClassLimit - 1];
        sum += val; sumSquares += val * val; w += 1;
        variance = sumSquares - (sum * sum) / w;
        const i4 = lowerClassLimit - 1;
        if (i4 !== 0) {
          for (let j = 2; j <= numClasses; j++) {
            if (varianceCombinations[l][j] >= variance + varianceCombinations[i4][j - 1]) {
              lowerClassLimits[l][j] = lowerClassLimit;
              varianceCombinations[l][j] = variance + varianceCombinations[i4][j - 1];
            }
          }
        }
      }
      lowerClassLimits[l][1] = 1;
      varianceCombinations[l][1] = variance;
    }

    const breaks = new Array(numClasses + 1);
    breaks[numClasses] = data[n - 1];
    breaks[0] = data[0];
    let k = n;
    for (let j = numClasses; j >= 2; j--) {
      const idx = lowerClassLimits[k][j] - 2;
      breaks[j - 1] = data[idx];
      k = lowerClassLimits[k][j] - 1;
    }
    return breaks.slice(1, numClasses); // interior break points only
  }

  // round a break value to a "nice" number so the legend is easy to read
  function roundNiceBreak(v) {
    let step;
    if (v < 200) step = 10;
    else if (v < 1000) step = 50;
    else if (v < 5000) step = 100;
    else if (v < 20000) step = 500;
    else step = 1000;
    return Math.round(v / step) * step;
  }
  function naturalBreaksRounded(values, numClasses) {
    const raw = jenksBreaks(values, numClasses);
    // round, then de-duplicate / re-sort in case rounding collapses two
    // breaks onto the same number
    const rounded = raw.map(roundNiceBreak);
    for (let i = 1; i < rounded.length; i++) {
      if (rounded[i] <= rounded[i - 1]) rounded[i] = rounded[i - 1] + roundNiceBreak(rounded[i - 1]) / 10 || rounded[i - 1] + 1;
    }
    return rounded;
  }
  function colorFor(value, breaks) {
    if (value === null || value === undefined) return "#DDD6C2";
    for (let i = 0; i < breaks.length; i++) if (value <= breaks[i]) return RAMP[i];
    return RAMP[RAMP.length - 1];
  }

  /* ---------------------------------------------------------------
     Header badge
  --------------------------------------------------------------- */
  function renderBadge() {
    const el = document.getElementById("filterBadge");
    el.textContent = state.block ? `${state.camp} · ${state.block}` : state.camp || "All camps";
  }

  /* ---------------------------------------------------------------
     Right column: KPI stack
  --------------------------------------------------------------- */
  const kpiStack = document.getElementById("kpiStack");

  function siteInfoFor(camp) {
    return SITE[camp] || SITE["__ALL__"];
  }

  function renderKPICards() {
    const rows = filteredRows();
    const { totals } = aggregate(rows);
    const femPct = totals.individuals ? Math.round((totals.female / totals.individuals) * 100) : 0;
    const malePct = 100 - femPct;

    // Four simple, single-number cards — kept deliberately plain so they
    // read at a glance. Add a 5th card here (copy one of the blocks below)
    // if you want another headline number.
    kpiStack.innerHTML = `
      <div class="panel kpi-card">
        <div class="label">Individuals</div>
        <div class="value">${fmt(totals.individuals)}</div>
      </div>
      <div class="panel kpi-card">
        <div class="label">Families</div>
        <div class="value">${fmt(totals.families)}</div>
      </div>
      <div class="panel kpi-card">
        <div class="label">Male</div>
        <div class="value">${fmt(totals.male)}<small>${malePct}%</small></div>
      </div>
      <div class="panel kpi-card brick">
        <div class="label">Female</div>
        <div class="value">${fmt(totals.female)}<small>${femPct}%</small></div>
      </div>
    `;
  }

  // The Site Info card mirrors a typical camp "fact sheet": administrative
  // area, physical size, block counts, density, and the camp's centroid
  // coordinates. It always describes the CAMP currently selected in the
  // filters (or the "All camps" totals when nothing is selected) — even if
  // you've also picked a specific Block, this card stays at camp level.
  function renderSiteInfo() {
    const scopeKey = state.camp || "__ALL__";
    const site = siteInfoFor(scopeKey);

    document.getElementById("siteInfoTitle").textContent = state.camp ? `${state.camp} Overview` : "All Camps Overview";

    const areaValue = acresToConfiguredUnit(site.area_acres);
    const areaText = areaValue !== null ? areaValue.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—";

    document.getElementById("siteInfoBody").innerHTML = `
      <table>
        <tr><td class="k">Upazilla</td><td class="v">${site.upazila || "—"}</td></tr>
        <tr><td class="k">${areaUnitLabel()}</td><td class="v">${areaText}</td></tr>
        <tr><td class="k">Blocks</td><td class="v">${fmt(site.n_blocks)}</td></tr>
        <tr><td class="k">Density (sq.m / person)</td><td class="v">${site.density_sqm_per_person ?? "—"}</td></tr>
        <tr><td class="k">Latitude (centroid)</td><td class="v">${site.centroid_lat ?? "—"}</td></tr>
        <tr><td class="k">Longitude (centroid)</td><td class="v">${site.centroid_lon ?? "—"}</td></tr>
      </table>
    `;
  }

  /* ---------------------------------------------------------------
     Map (Leaflet)
  --------------------------------------------------------------- */
  const geoBySsid = {};
  GEO.features.forEach((f) => (geoBySsid[f.properties.block_ssid] = f));

  const map = L.map("map", { scrollWheelZoom: true, zoomControl: true });
  L.tileLayer("https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png", {
    attribution: "&copy; OpenStreetMap &copy; CARTO", maxZoom: 18,
  }).addTo(map);

  // default view = the extent of the camp boundary layer (rather than a
  // hardcoded center/zoom), so the map always opens framed around the
  // actual camps regardless of where the data covers.
  function fitToCampExtent() {
    if (CAMP_OUTLINE_GEO && CAMP_OUTLINE_GEO.features.length) {
      map.fitBounds(L.geoJSON(CAMP_OUTLINE_GEO).getBounds(), { padding: [16, 16] });
    } else {
      map.setView([21.05, 92.18], 12);
    }
  }

  let geoLayer = null;
  let labelLayerGroup = L.layerGroup().addTo(map);
  let breaks = [];

  function metricValue(p) {
    return p[CONFIG.mapMetric];
  }

  function styleFeature(feature) {
    const p = feature.properties;
    const isActive = state.activeSsid && p.block_ssid === state.activeSsid;
    const inSelection = (!state.camp || p.campname === state.camp) && (!state.block || p.block_ssid === state.block);
    const val = metricValue(p) !== undefined ? metricValue(p) : null;
    return {
      fillColor: colorFor(val, breaks),
      weight: isActive ? 3 : 0.8,
      color: isActive ? COLOR.brick : "#8d8465",
      fillOpacity: inSelection ? 0.85 : 0.1,
      opacity: inSelection ? 1 : 0.2,
    };
  }

  function popupHtml(p) {
    if (p.individuals === undefined) {
      return `<div class="popup-title">${p.blockname || p.block_ssid}</div>
        <div class="popup-sub">${p.block_ssid} · ${p.campname}</div>
        <div class="popup-row"><span>No population record matched</span></div>`;
    }
    return `
      <div class="popup-title">${p.blockname || p.block_ssid}</div>
      <div class="popup-sub">${p.block_ssid} · ${p.campname}</div>
      <div class="popup-row"><span>Individuals</span><b>${fmt(p.individuals)}</b></div>
      <div class="popup-row"><span>Families</span><b>${fmt(p.families)}</b></div>
      <div class="popup-row"><span>Female</span><b>${fmt(p.female)}</b></div>
      <div class="popup-row"><span>Male</span><b>${fmt(p.male)}</b></div>`;
  }

  function buildGeoLayer() {
    if (geoLayer) map.removeLayer(geoLayer);
    geoLayer = L.geoJSON(GEO, {
      style: styleFeature,
      onEachFeature: (feature, layer) => {
        layer.bindPopup(popupHtml(feature.properties));
        layer.on("click", () => {
          state.activeSsid = feature.properties.block_ssid;
          highlightTableRow(state.activeSsid);
          refreshMapStyles();
        });
        layer.on("mouseover", () => layer.setStyle({ weight: 2.4 }));
        layer.on("mouseout", () => geoLayer.resetStyle(layer));
      },
    }).addTo(map);

    // camp-level dashed outline, drawn on top of the block layer so camp
    // borders are visible even though every block already has its own
    // thin solid border. Purely visual — not clickable (interactive:false).
    if (CONFIG.showCampOutline && CAMP_OUTLINE_GEO) {
      L.geoJSON(CAMP_OUTLINE_GEO, {
        interactive: false,
        style: () => ({
          color: CONFIG.campOutlineStyle.color,
          weight: CONFIG.campOutlineStyle.weight,
          dashArray: CONFIG.campOutlineStyle.dashArray,
          fill: CONFIG.campOutlineStyle.fillOpacity > 0,
          fillOpacity: CONFIG.campOutlineStyle.fillOpacity,
        }),
      }).addTo(map);
    }
  }

  function refreshMapStyles() {
    if (geoLayer) geoLayer.eachLayer((l) => l.setStyle(styleFeature(l.feature)));
  }

  // -------- labels: camp-level always, block-level only when a camp is focused --------
  function campCentroidLatLng(campName) {
    const s = SITE[campName];
    if (s && s.centroid_lat) return L.latLng(s.centroid_lat, s.centroid_lon);
    return null;
  }

  function rebuildLabels() {
    labelLayerGroup.clearLayers();

    if (CONFIG.showCampLabelsAlways && !state.camp) {
      ALL_CAMPS.forEach((camp) => {
        const ll = campCentroidLatLng(camp);
        if (!ll) return; // camp has no mapped boundary/centroid — skip its label
        const icon = L.divIcon({ className: "", html: `<div class="map-label">${camp}</div>`, iconSize: [0, 0] });
        L.marker(ll, { icon, interactive: false }).addTo(labelLayerGroup);
      });
    }

    if (CONFIG.showBlockLabelsWhenCampSelected && state.camp && geoLayer) {
      geoLayer.eachLayer((l) => {
        const p = l.feature.properties;
        if (p.campname !== state.camp) return;
        const center = l.getBounds().getCenter();
        const icon = L.divIcon({ className: "", html: `<div class="map-label block-label">${p.blocklabel || p.blockname}</div>`, iconSize: [0, 0] });
        L.marker(center, { icon, interactive: false }).addTo(labelLayerGroup);
      });
      // still show the camp's own name at its centroid for context
      const ll = campCentroidLatLng(state.camp);
      if (ll) {
        const icon = L.divIcon({ className: "", html: `<div class="map-label">${state.camp}</div>`, iconSize: [0, 0] });
        L.marker(ll, { icon, interactive: false }).addTo(labelLayerGroup);
      }
    }
  }

  function renderLegend() {
    const el = document.getElementById("mapLegend");
    if (!breaks.length) { el.innerHTML = ""; return; }
    let html = `<span class="lg-title">${CONFIG.mapMetric} / block</span>`;
    for (let i = 0; i < RAMP.length; i++) {
      const lo = i === 0 ? 1 : breaks[i - 1] + 1;
      const hi = i < breaks.length ? breaks[i] : null;
      html += `<span class="legend-row"><span class="legend-swatch" style="background:${RAMP[i]}"></span>${hi ? `${fmt(lo)}–${fmt(hi)}` : `${fmt(lo)}+`}</span>`;
    }
    html += `<span class="legend-row"><span class="legend-swatch" style="background:#DDD6C2"></span>no data</span>`;
    el.innerHTML = html;
  }

  /* ---------------------------------------------------------------
     Charts (Chart.js) — population pyramid + gender donut
  --------------------------------------------------------------- */
  Chart.defaults.font.family = "'Inter', sans-serif";
  Chart.defaults.color = COLOR.inkSoft;

  const pyramidChart = new Chart(document.getElementById("pyramidChart").getContext("2d"), {
    type: "bar",
    data: {
      labels: AGE_LABELS,
      datasets: [
        // wider bars (barPercentage/categoryPercentage close to 1) so each
        // age band reads as a solid block rather than a thin sliver
        { label: "Male", data: [], backgroundColor: COLOR.teal, borderRadius: 2, barPercentage: 0.98, categoryPercentage: 0.95 },
        { label: "Female", data: [], backgroundColor: COLOR.brick, borderRadius: 2, barPercentage: 0.98, categoryPercentage: 0.95 },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", align: "end", labels: { boxWidth: 10, font: { size: 11 } } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${fmt(Math.abs(ctx.raw))}` } },
      },
      scales: {
        x: { stacked: true, ticks: { callback: (v) => fmt(Math.abs(v)), font: { size: 10 } }, grid: { color: "#E4DDC7" } },
        y: { stacked: true, grid: { display: false }, ticks: { font: { size: 10.5 } } },
      },
    },
  });

  function renderCharts() {
    const rows = filteredRows();
    const { ageTotals } = aggregate(rows);

    // back-to-back population pyramid: male negative (left), female positive (right)
    pyramidChart.data.datasets[0].data = AGE_LABELS.map((l) => -ageTotals[l].m);
    pyramidChart.data.datasets[1].data = AGE_LABELS.map((l) => ageTotals[l].f);
    pyramidChart.update();
  }

  /* ---------------------------------------------------------------
     Register — "Population by Camp/Block". Camp-level rollup when no
     camp is selected, block-level rows when a camp is selected. Built
     as CSS-grid "rows" (not a <table>) so the CSS multi-column trick
     in .register-columns can flow rows into two columns.
  --------------------------------------------------------------- */
  const registerHeadRow = document.getElementById("registerHeadRow");
  const registerColumns = document.getElementById("registerColumns");

  const CAMP_COLS = [
    { key: "camp", label: "Camp" },
    { key: "n_blocks", label: "Blocks", num: true },
    { key: "families", label: "Families", num: true },
    { key: "individuals", label: "Individuals", num: true },
    { key: "female", label: "Female", num: true },
    { key: "male", label: "Male", num: true },
  ];
  const BLOCK_COLS = [
    { key: "camp", label: "Camp" },
    { key: "block", label: "Block" },
    { key: "block_ssid", label: "SSID", ssid: true },
    { key: "families", label: "Families", num: true },
    { key: "individuals", label: "Individuals", num: true },
    { key: "female", label: "Female", num: true },
    { key: "male", label: "Male", num: true },
  ];
  // column widths (as a CSS grid-template-columns value) for each mode —
  // applied to both the header row and every data row so they line up.
  const CAMP_GRID_TEMPLATE = "2.1fr 0.8fr 1fr 1.1fr 1fr 1fr";
  const BLOCK_GRID_TEMPLATE = "1.3fr 1.3fr 1.6fr 1fr 1.1fr 1fr 1fr";

  function isCampMode() { return !state.camp; }

  function campRollupRows() {
    const byCamp = {};
    POP.forEach((r) => {
      const c = byCamp[r.camp] || (byCamp[r.camp] = { camp: r.camp, n_blocks: 0, families: 0, individuals: 0, female: 0, male: 0 });
      c.n_blocks += 1; c.families += r.families; c.individuals += r.individuals; c.female += r.female; c.male += r.male;
    });
    return Object.values(byCamp);
  }

  function renderRegisterHead() {
    const cols = isCampMode() ? CAMP_COLS : BLOCK_COLS;
    registerHeadRow.style.gridTemplateColumns = isCampMode() ? CAMP_GRID_TEMPLATE : BLOCK_GRID_TEMPLATE;
    registerHeadRow.innerHTML = cols
      .map((c) => `<span data-key="${c.key}" class="${c.num ? "num" : ""} ${state.sortKey === c.key ? "sorted " + (state.sortDir === "asc" ? "asc" : "") : ""}">${c.label}</span>`)
      .join("");
    registerHeadRow.querySelectorAll("span").forEach((el) => {
      el.addEventListener("click", () => {
        const key = el.dataset.key;
        if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        else { state.sortKey = key; state.sortDir = "desc"; }
        renderRegister();
      });
    });
  }

  function renderRegister() {
    document.getElementById("registerTitle").textContent = "Population by Camp/Block";
    renderRegisterHead();

    let rows = isCampMode() ? campRollupRows() : filteredRows();
    rows = rows.slice().sort((a, b) => {
      const k = state.sortKey in (rows[0] || {}) ? state.sortKey : "individuals";
      let av = a[k], bv = b[k];
      if (typeof av === "string") { av = av.toLowerCase(); bv = (bv || "").toLowerCase(); }
      if (av < bv) return state.sortDir === "asc" ? -1 : 1;
      if (av > bv) return state.sortDir === "asc" ? 1 : -1;
      return 0;
    });

    const template = isCampMode() ? CAMP_GRID_TEMPLATE : BLOCK_GRID_TEMPLATE;

    function rowHtml(r) {
      if (isCampMode()) {
        return `
        <div class="register-row" data-camp="${r.camp}" style="grid-template-columns:${template}">
          <span>${r.camp}</span>
          <span class="num">${fmt(r.n_blocks)}</span>
          <span class="num">${fmt(r.families)}</span>
          <span class="num">${fmt(r.individuals)}</span>
          <span class="num">${fmt(r.female)}</span>
          <span class="num">${fmt(r.male)}</span>
        </div>`;
      }
      return `
        <div class="register-row ${r.block_ssid === state.activeSsid ? "active" : ""}" data-ssid="${r.block_ssid}" style="grid-template-columns:${template}">
          <span>${r.camp}</span>
          <span>${r.block}</span>
          <span class="ssid">${r.block_ssid}</span>
          <span class="num">${fmt(r.families)}</span>
          <span class="num">${fmt(r.individuals)}</span>
          <span class="num">${fmt(r.female)}</span>
          <span class="num">${fmt(r.male)}</span>
        </div>`;
    }

    registerColumns.innerHTML = rows.map(rowHtml).join("");

    if (isCampMode()) {
      registerColumns.querySelectorAll(".register-row").forEach((el) => el.addEventListener("click", () => selectCamp(el.dataset.camp)));
    } else {
      registerColumns.querySelectorAll(".register-row").forEach((el) => el.addEventListener("click", () => locateBlock(el.dataset.ssid)));
    }
    document.getElementById("registerCount").textContent = `${rows.length} row${rows.length === 1 ? "" : "s"}`;
  }

  function highlightTableRow(ssid) {
    registerColumns.querySelectorAll(".register-row[data-ssid]").forEach((el) => el.classList.toggle("active", el.dataset.ssid === ssid));
  }

  /* ---------------------------------------------------------------
     Locate / fly-to
  --------------------------------------------------------------- */
  function locateBlock(ssid) {
    state.activeSsid = ssid;
    highlightTableRow(ssid);
    refreshMapStyles();
    const feat = geoBySsid[ssid];
    if (feat && geoLayer) {
      geoLayer.eachLayer((l) => {
        if (l.feature.properties.block_ssid === ssid) {
          map.flyToBounds(l.getBounds(), { maxZoom: 16, duration: 0.6 });
          l.openPopup();
        }
      });
    }
  }

  function zoomToCamp(campName) {
    if (!campName) { fitToCampExtent(); return; }
    const feats = GEO.features.filter((f) => f.properties.campname === campName);
    if (!feats.length) return;
    const layer = L.geoJSON({ type: "FeatureCollection", features: feats });
    map.flyToBounds(layer.getBounds(), { maxZoom: 15, duration: 0.6 });
  }

  /* ---------------------------------------------------------------
     Filters
  --------------------------------------------------------------- */
  const campSelect = document.getElementById("campSelect");
  const blockSelect = document.getElementById("blockSelect");

  ALL_CAMPS.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c; opt.textContent = c;
    campSelect.appendChild(opt);
  });

  function populateBlockSelect() {
    blockSelect.innerHTML = '<option value="">All blocks</option>';
    if (!state.camp) { blockSelect.disabled = true; return; }
    blockSelect.disabled = false;
    rowsForCamp(state.camp)
      .slice()
      .sort((a, b) => a.block.localeCompare(b.block))
      .forEach((r) => {
        const opt = document.createElement("option");
        opt.value = r.block_ssid; opt.textContent = r.block;
        blockSelect.appendChild(opt);
      });
  }

  function selectCamp(campName) {
    state.camp = campName; state.block = ""; state.activeSsid = null;
    campSelect.value = campName;
    populateBlockSelect();
    onFilterChange();
    zoomToCamp(campName);
  }

  campSelect.addEventListener("change", () => selectCamp(campSelect.value));

  blockSelect.addEventListener("change", () => {
    state.block = blockSelect.value;
    state.activeSsid = state.block || null;
    onFilterChange();
    if (state.block) locateBlock(state.block);
    else zoomToCamp(state.camp);
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    state.camp = ""; state.block = ""; state.activeSsid = null;
    campSelect.value = ""; populateBlockSelect();
    onFilterChange();
    fitToCampExtent();
  });

  function onFilterChange() {
    renderBadge();
    renderKPICards();
    renderSiteInfo();
    renderCharts();
    renderRegister();
    refreshMapStyles();
    rebuildLabels();
  }

  /* ---------------------------------------------------------------
     Init
  --------------------------------------------------------------- */
  function init() {
    const allValues = GEO.features.map((f) => metricValue(f.properties)).filter((v) => v !== undefined);
    breaks = naturalBreaksRounded(allValues, RAMP.length);

    buildGeoLayer();
    fitToCampExtent();
    renderLegend();
    populateBlockSelect();
    onFilterChange();

    const unmapped = POP.length - GEO.features.filter((f) => f.properties.individuals !== undefined).length;
    document.getElementById("mapNote").textContent =
      unmapped > 0
        ? `${unmapped} block/cluster record${unmapped === 1 ? "" : "s"} have no mapped boundary and are excluded from the map, but included in KPIs, charts, and the register.`
        : "";

    // keep the footer summary honest even if the data files are swapped out later
    document.getElementById("footerLeft").textContent =
      `${POP.length} blocks · ${GEO.features.length} mapped boundaries · ${ALL_CAMPS.length} camps`;
  }

  init();
  } // end boot()

  boot();
})();
