/* Text, page and photo helpers. Everything runs on the phone; nothing is sent to a server. */
(function () {
  // "W2100 x D900 x H850 mm", "가로 120 세로 60 높이 75cm", "1,600 x 2,000 x 1,050" → {w,d,h} in cm
  function parseDims(t) {
    t = ' ' + t.replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/[＊*✕]/g, 'x') + ' ';
    const num = '(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m)?(?![a-z])';
    const lab = re => { const m = t.match(new RegExp('(?:' + re + ')\\s*[:：=]?\\s*' + num, 'i')); return m ? {v: +m[1], u: m[2]} : null };
    let W = lab('가로|너비|폭|width|(?<![a-z])W'), D = lab('깊이|세로|depth|(?<![a-z])D'), H = lab('높이|height|(?<![a-z])H'), unit;
    if (!(W && D && H)) {
      const m = t.match(new RegExp('[wdh]?\\s*' + num + '\\s*[x×X]\\s*[wdh]?\\s*' + num + '\\s*[x×X]\\s*[wdh]?\\s*' + num, 'i'));
      if (!m) return null;
      W = {v: +m[1], u: m[2]}; D = {v: +m[3], u: m[4]}; H = {v: +m[5], u: m[6]};
    }
    unit = (H.u || D.u || W.u || (t.match(/\d\s*(mm|cm)(?![a-z])/i) || [])[1] || '').toLowerCase();
    const max = Math.max(W.v, D.v, H.v);
    if (!unit) unit = max >= 700 ? 'mm' : max < 10 ? 'm' : 'cm';
    const f = {mm: .1, cm: 1, m: 100}[unit];
    const lines = t.split(/\n/).map(s => s.trim()).filter(s => s && !/^https?:/.test(s) && !/\d\s*[x×]\s*\d/.test(s) && s.length < 60);
    const r = x => Math.round(x * f * 10) / 10;
    const out = {w: r(W.v), d: r(D.v), h: r(H.v), unit, type: guessType(t), name: lines[0] || ''};
    return [out.w, out.d, out.h].every(v => v >= 3 && v <= 1500) ? out : null;
  }
  function guessType(t) {
    const a = t.toLowerCase();
    return /소파|sofa|카우치/.test(a) ? 'sofa' : /침대|bed|매트리스|프레임/.test(a) ? 'bed' : /책상|desk|데스크/.test(a) ? 'desk'
      : /커튼|curtain|블라인드/.test(a) ? 'curtain' : /러그|카페트|카펫|rug|carpet/.test(a) ? 'rug' : /tv|티비|텔레비전/.test(a) ? 'tv'
      : /식탁|테이블|table/.test(a) ? 'table' : /의자|체어|chair|스툴/.test(a) ? 'chair' : /책장|선반|shelf|랙/.test(a) ? 'shelf'
      : /수납|서랍|장롱|옷장|캐비닛|cabinet/.test(a) ? 'cabinet' : 'box';
  }
  const ent = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' ');
  // product page HTML → {name, image, dims, text}
  function parsePage(html, url) {
    const meta = p => { const m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + p + '["\'][^>]*>', 'i')); const c = m && m[0].match(/content=["']([^"']*)["']/i); return c ? ent(c[1]).trim() : '' };
    let name = meta('og:title') || meta('twitter:title') || ent((html.match(/<title[^>]*>([^<]*)/i) || [])[1] || '').trim();
    let image = meta('og:image') || meta('twitter:image');
    let dims = null;
    // JSON-LD Product: width / depth / height
    for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk);
          if (/Product/i.test(o['@type'])) {
            name = name || o.name; if (!image) image = Array.isArray(o.image) ? o.image[0] : (o.image && o.image.url) || o.image;
            const q = v => v && (typeof v === 'object' ? `${v.value}${/MMT/i.test(v.unitCode || '') ? 'mm' : /MTR/i.test(v.unitCode || '') ? 'm' : 'cm'}` : String(v));
            if (o.width && o.depth && o.height) dims = parseDims(`W ${q(o.width)} D ${q(o.depth)} H ${q(o.height)}`);
          }
          Object.values(o).forEach(walk) };
        walk(JSON.parse(m[1]));
      } catch (e) {}
    }
    const text = ent(html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ');
    dims = dims || parseDims(name) || parseDims(text);
    if (image && !/^https?:/i.test(image)) { try { image = new URL(image, url).href } catch (e) {} }
    if (dims) dims.type = guessType(name + ' ' + (dims.type === 'box' ? text.slice(0, 3000) : ''));
    return {name: name.slice(0, 80), image, dims, type: guessType(name)};
  }
  // Remove a plain background (white, grey, studio) by flood-filling from the edges.
  // Returns a new canvas with transparency, cropped to the object, or null when the background isn't plain.
  function removeBg(src) {
    const W = src.width, H = src.height, x = src.getContext('2d'), im = x.getImageData(0, 0, W, H), p = im.data;
    const edge = [];
    for (let i = 0; i < W; i += 4) edge.push(i, i + (H - 1) * W);
    for (let j = 0; j < H; j += 4) edge.push(j * W, j * W + W - 1);
    const med = [0, 1, 2].map(c => { const v = edge.map(k => p[k * 4 + c]).sort((a, b) => a - b); return v[v.length >> 1] });
    const close = k => Math.abs(p[k * 4] - med[0]) + Math.abs(p[k * 4 + 1] - med[1]) + Math.abs(p[k * 4 + 2] - med[2]) < 60;
    if (edge.filter(close).length < edge.length * .6) return null;   // busy background: leave the photo alone
    const seen = new Uint8Array(W * H), st = edge.filter(close);
    for (const k of st) seen[k] = 1;
    while (st.length) {
      const k = st.pop(), cx = k % W, cy = (k / W) | 0;
      for (const n of [cx > 0 ? k - 1 : -1, cx < W - 1 ? k + 1 : -1, cy > 0 ? k - W : -1, cy < H - 1 ? k + W : -1])
        if (n >= 0 && !seen[n] && close(n)) { seen[n] = 1; st.push(n) }
    }
    let x0 = W, y0 = H, x1 = 0, y1 = 0, kept = 0;
    for (let k = 0; k < W * H; k++) if (seen[k]) p[k * 4 + 3] = 0; else { kept++; const cx = k % W, cy = (k / W) | 0; if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy }
    if (kept < W * H * .03) return null;
    x.putImageData(im, 0, 0);
    const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
    c.getContext('2d').drawImage(src, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    return c;
  }
  // dominant colour of a band (fractions y0..y1); skips transparent and near-white pixels when asked
  function domColor(src, y0 = 0, y1 = 1, skipBg = false) {
    const c = document.createElement('canvas'); c.width = c.height = 48;
    const x = c.getContext('2d'); x.drawImage(src, 0, 0, 48, 48);
    const p = x.getImageData(0, Math.floor(48 * y0), 48, Math.max(1, Math.floor(48 * (y1 - y0)))).data, b = new Map();
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i], g = p[i + 1], bl = p[i + 2];
      if (p[i + 3] < 128 || (skipBg && r > 228 && g > 228 && bl > 228)) continue;
      const k = (r >> 5) << 6 | (g >> 5) << 3 | (bl >> 5), v = b.get(k) || [0, 0, 0, 0];
      v[0] += r; v[1] += g; v[2] += bl; v[3]++; b.set(k, v);
    }
    let best = null; for (const v of b.values()) if (!best || v[3] > best[3]) best = v;
    return best ? '#' + best.slice(0, 3).map(s => Math.round(s / best[3]).toString(16).padStart(2, '0')).join('') : '#888888';
  }
  window.FR = {parseDims, parsePage, removeBg, domColor, guessType};
})();
