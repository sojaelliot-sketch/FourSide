# Design

The website's pages are designed here first, as a clickable prototype, before the real pages are built.

```
design/
├── source/            EDIT THESE
│   ├── main/          every logged-in page (My Club, Play, Transfers, ...)
│   │   ├── parts.json         the order the parts are joined in
│   │   ├── markup/            HTML: shell, pages/ (one file per page), overlays/ (one per pop-up)
│   │   ├── styles/main.css    all styles and animations
│   │   └── logic/             data/ (prices, tactics, items) and component/ (one file per feature)
│   └── match/         the match: markup, styles/match.css, engine/ (16 parts), component/
├── prototype/         BUILT, don't edit: Main.dc.html, MatchView.dc.html + Badge, Kit, StadiumView, canvas.json
├── legacy/            older prototypes kept for reference (front page, first match viewer)
└── build.js           joins source/ into prototype/
```

After editing anything in `source/`, run from the repo root:

```
npm run build:design   # rebuilds the prototype, the match-sim engine and game-core data
npm test               # fails if anything is out of date
```

Live prototype: https://claude.ai/artifact/9TGDMcEFPRDu3tZmg3LPdF (publish `prototype/` files to update it).
Front page: https://claude.ai/artifact/QoSVbSd4exUCsEjS1vRtav
