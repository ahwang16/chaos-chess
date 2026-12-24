/* Color palettes for the board and panel, plus dark mode.
   Loaded in <head> so the saved look applies before the first paint.
   Each palette sets CSS custom properties on <html>; `dark` overrides the
   page colors (background, panel, text) and keeps the board's own colors. */
(function () {
  const PALETTES = [
  {"id": "unicorn-fluff", "name": "Unicorn Fluff", "light": {"bg": "#dcd6f7", "surface": "#fffbf3", "light": "#fff8ec", "dark": "#e9bccb", "ink": "#3d2f5e", "muted": "#54467a", "accent": "#6b4a92", "spark": "#d9a23a", "soft": "#eeeafb", "line": "#c9bee8", "prev": "#8a8794", "hl": "#f5c542", "hl-edge": "#c99214", "btn-ink": "#ffffff", "piece-ink": "#3d2f5e", "piece-halo": "0 0 2px #fff8ec", "op-sel": 0.65, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#54467a", "coord-dark": "#54467a"}, "dark": {"bg": "#1f1a2e", "surface": "#2a2340", "soft": "#352c50", "line": "#4a3f6b", "ink": "#f1ebff", "muted": "#b9aed8", "accent": "#c9a6f0", "btn-ink": "#1f1a2e"}},
  {"id": "cotton-candy", "name": "Cotton Candy", "light": {"bg": "#fbe6ef", "surface": "#fffafc", "light": "#e6f2fc", "dark": "#f6b6cf", "ink": "#4a2d5c", "muted": "#6a4a7a", "accent": "#8a5fc7", "spark": "#f08cb8", "soft": "#f3eafc", "line": "#e3c9e6", "prev": "#8f8a99", "hl": "#b79cf2", "hl-edge": "#7d5fd0", "btn-ink": "#ffffff", "piece-ink": "#4a2d5c", "piece-halo": "0 0 2px #e6f2fc", "op-sel": 0.65, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#6a4a7a", "coord-dark": "#6a4a7a"}, "dark": {"bg": "#24182a", "surface": "#2f2036", "soft": "#3b2a44", "line": "#5a4466", "ink": "#fdeaf3", "muted": "#d4b8cc", "accent": "#c8b2ff", "btn-ink": "#24182a"}},
  {"id": "ice-cream-dream", "name": "Ice Cream Dream", "light": {"bg": "#fde3c8", "surface": "#fffaf1", "light": "#fcf3dc", "dark": "#f6b27a", "ink": "#4f2e22", "muted": "#6e4a38", "accent": "#cf5f33", "spark": "#e09b3d", "soft": "#fbeedd", "line": "#efd0ad", "prev": "#94867c", "hl": "#ee6f88", "hl-edge": "#c2445f", "btn-ink": "#ffffff", "piece-ink": "#4f2e22", "piece-halo": "0 0 2px #fcf3dc", "op-sel": 0.65, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#6e4a38", "coord-dark": "#6e4a38"}, "dark": {"bg": "#2a1c15", "surface": "#36251c", "soft": "#443026", "line": "#5e4436", "ink": "#fff1e2", "muted": "#d9bfa6", "accent": "#ffab6e", "btn-ink": "#2a1c15"}},
  {"id": "jungle-juice", "name": "Jungle Juice", "light": {"bg": "#d6f2c2", "surface": "#fffdf0", "light": "#ffe866", "dark": "#7ccb5e", "ink": "#1f3a17", "muted": "#3f5c33", "accent": "#2e8b2a", "spark": "#ffc400", "soft": "#ecf7dc", "line": "#bfe0a3", "prev": "#7d8577", "hl": "#1f8fff", "hl-edge": "#0a5fc2", "btn-ink": "#ffffff", "piece-ink": "#1f3a17", "piece-halo": "0 0 2px #ffe866", "op-sel": 0.65, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#3f5c33", "coord-dark": "#3f5c33"}, "dark": {"bg": "#132413", "surface": "#1b311a", "soft": "#244023", "line": "#3a5e36", "ink": "#f6fbe6", "muted": "#bfd9ad", "accent": "#ffe24a", "btn-ink": "#132413"}},
  {"id": "forgotten-library", "name": "Forgotten Library", "light": {"bg": "#ece2cf", "surface": "#fdf9f0", "light": "#faf4e6", "dark": "#a87b52", "ink": "#382819", "muted": "#5c4835", "accent": "#6b4226", "spark": "#b58a3a", "soft": "#f3ebdb", "line": "#dccbae", "prev": "#8c8378", "hl": "#170a03", "hl-edge": "#000000", "btn-ink": "#ffffff", "piece-ink": "#382819", "piece-halo": "1px 0 #faf4e6, -1px 0 #faf4e6, 0 1px #faf4e6, 0 -1px #faf4e6, 0 0 3px #faf4e6", "op-sel": 0.72, "op-target": 0.58, "op-cap": 0.62, "dark-img": "radial-gradient(circle at 30% 30%, rgba(255,240,215,.14), transparent 60%), radial-gradient(circle at 75% 80%, rgba(90,55,25,.12), transparent 55%)", "hl-img": "linear-gradient(135deg, #5a3218 0%, #2a1406 55%, #120701 100%)", "coord-light": "#5c4835", "coord-dark": "#5c4835"}, "dark": {"bg": "#1f1813", "surface": "#2a211a", "soft": "#352a21", "line": "#4d3e31", "ink": "#f6ecdc", "muted": "#cdb89d", "accent": "#d9a777", "btn-ink": "#1f1813"}},
  {"id": "dressed-to-the-nines", "name": "Dressed to the Nines", "light": {"bg": "#e7e7ec", "surface": "#ffffff", "light": "#f7f6f2", "dark": "#121214", "ink": "#141418", "muted": "#4a4a55", "accent": "#1f4fbf", "spark": "#8fa8e8", "soft": "#f0f0f4", "line": "#d2d2da", "prev": "#7d7d86", "hl": "#2f62d6", "hl-edge": "#1a3f9e", "btn-ink": "#ffffff", "piece-ink": "#141418", "piece-halo": "1px 0 #f7f6f2, -1px 0 #f7f6f2, 0 1px #f7f6f2, 0 -1px #f7f6f2", "op-sel": 0.6, "op-target": 0.45, "op-cap": 0.5, "light-img": "linear-gradient(180deg, #ffffff 0%, #f1f0ea 100%)", "dark-img": "linear-gradient(135deg, #34343c 0%, #121214 38%, #0a0a0c 62%, #24242a 100%)", "coord-light": "#4a4a55", "coord-dark": "#c9c9d2"}, "dark": {"bg": "#0a0a0c", "surface": "#141418", "soft": "#1e1e24", "line": "#33333c", "ink": "#f4f4f6", "muted": "#a9a9b6", "accent": "#7ea2ff", "btn-ink": "#0a0a0c"}},
  {"id": "picnic-skies", "name": "Picnic Skies", "light": {"bg": "#c9e9ff", "surface": "#ffffff", "light": "#ffffff", "dark": "#5cbdf7", "ink": "#173a5e", "muted": "#33597f", "accent": "#ffc21a", "spark": "#ffc21a", "soft": "#e6f5ff", "line": "#b5dcf7", "prev": "#8a94a0", "hl": "#ffd21f", "hl-edge": "#f29d00", "btn-ink": "#173a5e", "piece-ink": "#173a5e", "piece-halo": "0 0 2px #ffffff", "op-sel": 0.65, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#33597f", "coord-dark": "#33597f"}, "dark": {"bg": "#10263f", "surface": "#173353", "soft": "#1f4066", "line": "#2f5884", "ink": "#eef7ff", "muted": "#aecbe8", "accent": "#ffc21a", "btn-ink": "#10263f"}},
  {"id": "nyan-cat", "name": "Nyan Cat", "light": {"bg": "#f4eef8", "surface": "#ffffff", "light": "#a7a7a9", "dark": "#ff6b6b", "ink": "#2a2550", "muted": "#4d4775", "accent": "#ff8fc6", "spark": "#ffd84d", "soft": "#f2eef6", "line": "#ddd6e6", "prev": "#8b8a96", "hl": "#ff99cc", "hl-edge": "#f7c98b", "btn-ink": "#2a2550", "piece-ink": "#2a2550", "piece-halo": "0 0 2px #ffffff, 0 0 3px #ffffff", "op-sel": 0.88, "op-target": 0.75, "op-cap": 0.8, "dark-img": "linear-gradient(180deg, #ff6b6b 0 16.66%, #ffa24c 16.66% 33.33%, #ffd84d 33.33% 50%, #7ad66b 50% 66.66%, #4ea8f5 66.66% 83.33%, #8f6cf0 83.33% 100%)", "edge-w": 0.1, "coord-light": "#4d4775", "coord-dark": "#4d4775"}, "dark": {"bg": "#0e2a5c", "surface": "#15356f", "soft": "#1d4282", "line": "#2f5aa0", "ink": "#f3f1ff", "muted": "#b9c3ea", "accent": "#ff7ac4", "btn-ink": "#0e2a5c"}},
  {"id": "down-the-shore", "name": "Down the Shore", "light": {"bg": "#d6f4f7", "surface": "#fffdf8", "light": "#fbf5e6", "dark": "#5fd3d8", "ink": "#0f3b4a", "muted": "#2f5f6e", "accent": "#0f9fb3", "spark": "#ffc94d", "soft": "#eaf8f9", "line": "#bfe6ea", "prev": "#8a9296", "hl": "#55691f", "hl-edge": "#2f3d0e", "btn-ink": "#ffffff", "piece-ink": "#0f3b4a", "piece-halo": "0 0 2px #fbf5e6", "op-sel": 0.6, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#2f5f6e", "coord-dark": "#2f5f6e"}, "dark": {"bg": "#0a2838", "surface": "#0f3447", "soft": "#164258", "line": "#245b75", "ink": "#eefcff", "muted": "#a8d8e2", "accent": "#5fe0e6", "btn-ink": "#0a2838"}},
  {"id": "pizza", "name": "Pizza", "light": {"bg": "#fbe7cc", "surface": "#fffaf0", "light": "#fdf5e0", "dark": "#cf9356", "ink": "#45281a", "muted": "#68463a", "accent": "#c9362c", "spark": "#4f9a3c", "soft": "#f8ecd8", "line": "#ebcfa8", "prev": "#8f8478", "hl": "#c9362c", "hl-edge": "#8e1d16", "btn-ink": "#ffffff", "piece-ink": "#45281a", "piece-halo": "0 0 2px #fdf5e0", "op-sel": 0.65, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#68463a", "coord-dark": "#68463a"}, "dark": {"bg": "#2a1a12", "surface": "#36231a", "soft": "#442d22", "line": "#5f4233", "ink": "#fff3e3", "muted": "#dcc0a6", "accent": "#ff7a5c", "btn-ink": "#2a1a12"}, "shape": "circle"},
  {"id": "ube-matcha-latte", "name": "Ube Matcha Latte", "light": {"bg": "#edf1e0", "surface": "#fdfdf6", "light": "#e6eed0", "dark": "#94b46c", "ink": "#2e3a22", "muted": "#4f5c40", "accent": "#7a4ca8", "spark": "#b88ad8", "soft": "#f1f2e6", "line": "#d3dcbd", "prev": "#878b80", "hl": "#8a58c0", "hl-edge": "#5a2f8c", "btn-ink": "#ffffff", "piece-ink": "#2e3a22", "piece-halo": "0 0 2px #e6eed0", "op-sel": 0.6, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#4f5c40", "coord-dark": "#4f5c40"}, "dark": {"bg": "#1b2216", "surface": "#242d1e", "soft": "#2e3a27", "line": "#46553b", "ink": "#f2f6e6", "muted": "#c0ccad", "accent": "#c9a3ec", "btn-ink": "#1b2216"}},
  {"id": "lemonade-stand", "name": "Lemonade Stand", "light": {"bg": "#ffeb8a", "surface": "#fffdf5", "light": "#fffdf5", "dark": "#ffd21a", "ink": "#5a3a0a", "muted": "#7a5418", "accent": "#ff4f8b", "spark": "#ff9f1a", "soft": "#fff4c4", "line": "#ffdf70", "prev": "#9a9480", "hl": "#ff6f9f", "hl-edge": "#e8336f", "btn-ink": "#ffffff", "piece-ink": "#5a3a0a", "piece-halo": "0 0 2px #ffffff", "op-sel": 0.7, "op-target": 0.55, "op-cap": 0.6, "coord-light": "#7a5418", "coord-dark": "#7a5418"}, "dark": {"bg": "#2e1d0c", "surface": "#3b2712", "soft": "#4a3218", "line": "#6a4a22", "ink": "#fff6dc", "muted": "#efd29a", "accent": "#ff7aa6", "btn-ink": "#2e1d0c"}},
  {"id": "vomit", "name": "Vomit", "light": {"bg": "#d8d4a2", "surface": "#f2efcf", "light": "#d3d993", "dark": "#8e7424", "ink": "#36301a", "muted": "#575032", "accent": "#7d8a1c", "spark": "#cdb81e", "soft": "#e8e4bc", "line": "#cfc98f", "prev": "#7c7a68", "hl": "#e3d136", "hl-edge": "#9e8c0e", "btn-ink": "#ffffff", "piece-ink": "#36301a", "piece-halo": "0 0 2px #f0f2cc", "op-sel": 0.7, "op-target": 0.55, "op-cap": 0.6, "coord-light": "#575032", "coord-dark": "#575032"}, "dark": {"bg": "#1f1d10", "surface": "#2a2716", "soft": "#35321d", "line": "#504b2c", "ink": "#f3f0d2", "muted": "#cfc99e", "accent": "#e3d136", "btn-ink": "#1f1d10"}},
  {"id": "soleanna", "name": "Soleanna", "light": {"bg": "#e6efff", "surface": "#ffffff", "light": "#f7f9ff", "dark": "#14307a", "ink": "#0f1f4d", "muted": "#3a4c7a", "accent": "#2f66d8", "spark": "#ffcc1a", "soft": "#edf3ff", "line": "#c6d6f5", "prev": "#ffcc1a", "hl": "#ffcc1a", "hl-edge": "#c98a00", "btn-ink": "#ffffff", "piece-ink": "#15151b", "piece-white": "#2563eb", "piece-white-edge": "#ffffff", "piece-halo": "1.5px 0 #e3262e, -1.5px 0 #e3262e, 0 1.5px #e3262e, 0 -1.5px #e3262e, 1.5px 1.5px #e3262e, -1.5px -1.5px #e3262e, 1.5px -1.5px #e3262e, -1.5px 1.5px #e3262e, 0 0 5px rgba(255,255,255,.7)", "op-sel": 0.6, "op-target": 0.45, "op-cap": 0.5, "light-img": "linear-gradient(180deg, #ffffff 0%, #eef3fc 100%)", "dark-img": "linear-gradient(180deg, rgba(255,255,255,.16) 0 46%, rgba(255,255,255,0) 47%), linear-gradient(160deg, #2f66d8 0%, #14307a 100%)", "coord-light": "#3a4c7a", "coord-dark": "#dce7ff"}, "dark": {"bg": "#081233", "surface": "#0f1d47", "soft": "#16275a", "line": "#2a3f7a", "ink": "#eef3ff", "muted": "#a9b8e0", "accent": "#ffcc1a", "btn-ink": "#081233"}, "shape": "ring", "fx": "soleanna"},
  {"id": "tuna", "name": "TUNA", "light": {"bg": "#fbe4e2", "surface": "#ffffff", "light": "#fffaf8", "dark": "#d62839", "ink": "#4a0d14", "muted": "#7a2a33", "accent": "#d62839", "spark": "#ff8f9a", "soft": "#fff1f0", "line": "#f3c9cb", "prev": "#7a1420", "hl": "#3b1d12", "hl-edge": "#1e0a06", "btn-ink": "#ffffff", "piece-ink": "#4a0d14", "piece-halo": "none", "op-sel": 0.45, "op-target": 0.45, "op-cap": 0.5, "coord-light": "#b01e2e", "coord-dark": "#ffffff"}, "dark": {"bg": "#2a0a0e", "surface": "#360f14", "soft": "#43151b", "line": "#5e2129", "ink": "#fff0f0", "muted": "#e8b4b9", "accent": "#ff6b78", "btn-ink": "#2a0a0e"}, "shape": "soy", "pieces": "nigiri"},
  {"id": "a-platypus", "name": "A PLATYPUS??", "light": {"bg": "#d4efeb", "surface": "#fbfefd", "light": "#f8ac3c", "dark": "#2c9f99", "ink": "#12333a", "muted": "#2f5359", "accent": "#1c7f7a", "spark": "#f39a1f", "soft": "#e6f5f2", "line": "#b9e0da", "prev": "#7f8a88", "hl": "#5a3a30", "hl-edge": "#2e1b15", "btn-ink": "#ffffff", "piece-ink": "#12333a", "piece-halo": "0 0 2px #fde3bd, 0 0 3px #fde3bd", "op-sel": 0.68, "op-target": 0.52, "op-cap": 0.58, "coord-light": "#2f5359", "coord-dark": "#2f5359"}, "dark": {"bg": "#0d2527", "surface": "#123133", "soft": "#183e40", "line": "#25595b", "ink": "#ecfbf8", "muted": "#a6d6cf", "accent": "#f8ac3c", "btn-ink": "#0d2527"}}
  ];

  const KEY = 'chaosChess.look';
  const root = document.documentElement;
  const byId = new Map(PALETTES.map((p) => [p.id, p]));
  let look = { palette: PALETTES[0].id, dark: window.matchMedia('(prefers-color-scheme: dark)').matches };
  try {
    look = { ...look, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch (_) { /* storage blocked or bad data: use the defaults */ }
  if (!byId.has(look.palette)) look.palette = PALETTES[0].id;

  // Themes a game can switch on by itself (an opening, say), laid over the
  // chosen palette until it is switched off. Never saved.
  const THEMES = {
    crab: {
      light: { "bg": "#fdeee8", "surface": "#fffaf7", "light": "#fcd5cc", "dark": "#e8663f", "ink": "#4a1a10", "muted": "#7f3424", "accent": "#b83d24", "spark": "#fbe38a", "soft": "#f9dcd3", "line": "#f2c4b8", "prev": "#8a3a28", "hl": "#fbe38a", "hl-edge": "#d9a91f", "hl-img": "#fbe38a", "light-img": "none", "dark-img": "none", "edge-w": 0.07, "btn-ink": "#ffffff", "piece-ink": "#4a1a10", "piece-white": "#fffdf7", "piece-white-edge": "#4a1a10", "piece-halo": "0 0 2px #fcd5cc", "op-sel": 0.85, "op-target": 0.7, "op-cap": 0.75, "coord-light": "#7f3424", "coord-dark": "#4a1a10" },
      dark: { "bg": "#2a1410", "surface": "#361a14", "soft": "#43221a", "line": "#5e3226", "ink": "#ffeee8", "muted": "#e0b3a6", "accent": "#ff8a66", "btn-ink": "#2a1410" },
    },
    // London System: Union Jack squares against white. Highlights are brass (style.css).
    london: {
      light: { "bg": "#e8ebf4", "surface": "#fbfaf7", "light": "#fbf8f2", "dark": "#3f5aa8", "ink": "#1d2240", "muted": "#4a5076", "accent": "#c8202f", "spark": "#f5b400", "soft": "#eef0f7", "line": "#cdd3e6", "prev": "#5a6088", "hl": "#f5b400", "hl-edge": "#a15c00", "hl-img": "#f5b400", "light-img": "none", "dark-img": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 60' preserveAspectRatio='none'%3E%3Crect width='60' height='60' fill='%233f5aa8'/%3E%3Cpath d='M0 0L60 60M60 0L0 60' stroke='%23fffdf8' stroke-width='10'/%3E%3Cpath d='M0 0L60 60M60 0L0 60' stroke='%23e04b57' stroke-width='3'/%3E%3Cpath d='M30 0V60M0 30H60' stroke='%23fffdf8' stroke-width='18'/%3E%3Cpath d='M30 0V60M0 30H60' stroke='%23e04b57' stroke-width='10'/%3E%3C/svg%3E\")", "edge-w": 0.07, "btn-ink": "#ffffff", "piece-ink": "#1d2240", "piece-halo": "none", "op-sel": 0.32, "op-target": 1, "op-cap": 1, "coord-light": "#4a5076", "coord-dark": "#ffffff" },
      dark: { "bg": "#10162e", "surface": "#18203d", "soft": "#20294b", "line": "#33406b", "ink": "#eef1fb", "muted": "#b3bbd8", "accent": "#ff6b78", "btn-ink": "#10162e" },
    },
    // French Defense: cream squares; dark ones alternate blue and red by
    // diagonal (.sq.alt, style.css). Highlights are gold fleurs-de-lis (style.css).
    french: {
      light: { "bg": "#f4efe6", "surface": "#fffcf6", "light": "#fbf7ef", "dark": "#3d5bb0", "ink": "#2a2440", "muted": "#5a5470", "accent": "#3d5bb0", "spark": "#ffc82e", "soft": "#f7f1e6", "line": "#e4dccd", "prev": "#7a7490", "hl": "#ffc82e", "hl-edge": "#6b3a00", "hl-img": "#ffc82e", "light-img": "none", "dark-img": "none", "edge-w": 0.07, "btn-ink": "#ffffff", "piece-ink": "#2a2440", "piece-halo": "none", "op-sel": 0.32, "op-target": 1, "op-cap": 1, "coord-light": "#5a5470", "coord-dark": "#ffffff" },
      dark: { "bg": "#161a33", "surface": "#1e2342", "soft": "#272d52", "line": "#3a4270", "ink": "#f3f0fa", "muted": "#bcb7d4", "accent": "#ff7a85", "btn-ink": "#161a33" },
    },
  };
  let theme = null;

  let applied = [];
  function apply() {
    const p = byId.get(look.palette);
    const t = theme && THEMES[theme];
    let vars = look.dark ? { ...p.light, ...p.dark } : { ...p.light };
    if (t) vars = look.dark ? { ...vars, ...t.light, ...t.dark } : { ...vars, ...t.light };
    for (const name of applied) root.style.removeProperty(`--${name}`);
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--${name}`, value);
    applied = Object.keys(vars);
    root.dataset.mode = look.dark ? 'dark' : 'light';
    root.dataset.shape = t ? 'square' : p.shape || 'square';
    // Move and capture effects (see moveFx in ui.js); a game theme turns them off.
    if (!t && p.fx) root.dataset.fx = p.fx;
    else delete root.dataset.fx;
    // Piece art other than the glyphs (see pieceArt in ui.js); a game theme brings its own.
    if (!t && p.pieces) root.dataset.pieces = p.pieces;
    else delete root.dataset.pieces;
    if (t) root.dataset.theme = theme;
    else delete root.dataset.theme;
  }

  /** Lay a theme (a THEMES key) over the palette, or take it off with null. */
  function setTheme(id) {
    const next = THEMES[id] ? id : null;
    if (next === theme) return;
    theme = next;
    apply();
  }

  function set(change) {
    look = { ...look, ...change };
    if (!byId.has(look.palette)) look.palette = PALETTES[0].id;
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch (_) { /* not saved, still applied */ }
    apply();
  }

  apply();
  window.Palettes = { list: PALETTES, get: () => ({ ...look }), set, setTheme, theme: () => theme };
})();
