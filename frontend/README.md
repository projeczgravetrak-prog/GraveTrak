# GraveTrak frontend

The current frontend is a React application served by Vite. For this local
handoff, start it from the project root with `START-FRONTEND.ps1`; see
[START_HERE.md](../START_HERE.md) for setup.

Use Node.js **22.13 or newer** for the current PDF-reading dependency. The Mayor's
cause-of-death reader and its worker/language assets load only when reviewing a
certificate. See [cause-of-death review](../docs/cause-of-death-review.md).

## Source map

| File or folder | Purpose |
|---|---|
| [index.html](index.html) | Vite HTML entry point |
| [src/main.jsx](src/main.jsx) | Mounts React, imports global styles, registers the production service worker |
| [src/App.jsx](src/App.jsx) | Selects screens, handles login/session state, and routes roles |
| [src/api.js](src/api.js) | Calls the Django API |
| [src/pages/](src/pages/) | Landing page and public cemetery map |
| [src/components/admin/AdminDashboard.jsx](src/components/admin/AdminDashboard.jsx) | Routes office roles to their office modules |
| [src/components/admin/mayor/](src/components/admin/mayor/) | Mayor's Office UI |
| [src/components/admin/cpdo/](src/components/admin/cpdo/) | City Planning UI |
| [src/components/admin/cemetery/](src/components/admin/cemetery/) | Cemetery Office UI |
| [src/components/admin/shared/](src/components/admin/shared/) | Shared office panels |
| [src/components/admin/legacy/](src/components/admin/legacy/) | Active shared workspace still used by office wrappers |
| [src/components/shared/](src/components/shared/) | Reusable UI controls |
| [src/hooks/](src/hooks/) | Reusable React state and effects |
| [src/utils/README.md](src/utils/README.md) | Helpers and tests grouped into `user/`, `cmo/`, `cpdo/`, `cemetery-staff/`, and `shared/` |
| [src/data/](src/data/) | Shared configuration, guides, and map data |
| [styles.css](styles.css) | Global styles, imported by `src/main.jsx` |
| [public/](public/) | Static assets, manifest, and service worker |
| [anothermap.json](anothermap.json) | Map data imported by active React map components |

For model names and the complete frontend-to-backend feature map, use
[CODE_GUIDE.md](../docs/CODE_GUIDE.md).

## Commands

Run from this `frontend/` directory after installing dependencies:

```powershell
npm run dev
npm test
npm run build
npm run preview
```

The development server proxies `/api` requests to `http://127.0.0.1:8000` using
[vite.config.js](vite.config.js). Production API configuration is described in
[.env.example](.env.example).

`node_modules/` contains installed dependencies and `dist/` contains generated
build output. Edit source files rather than these generated folders.

Keep utility tests next to the helper they exercise in the appropriate role or
shared subfolder. `npm test` discovers tests recursively. The
[utility guide](src/utils/README.md) maps each feature to its files. Put
role-specific UI under the matching office folder and reusable controls under
`components/shared/`.
