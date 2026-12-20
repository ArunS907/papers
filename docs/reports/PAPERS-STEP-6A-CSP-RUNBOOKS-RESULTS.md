# Papers Standalone Security Remediation — Step 6A Results (CSP Stage 2 & Runbooks)

**Date:** 2026-12-03  
**Workspace:** `C:\Users\arung\Documents\Papers-Extraction`  
**Baseline Plan:** `docs/reports/PAPERS-STANDALONE-SECURITY-REMEDIATION-PLAN-R2.md` (Step 6A only)  
**Scope:** Extract inline `<script>` blocks, pin `@tabler/icons-webfont` to `3.31.0`, configure Helmet CSP in **report-only** mode, and create MongoDB backup/recovery and staging deployment/smoke-test runbooks.

---

## 1. Files Modified / Created & SHA-256 Hashes

| File | Action | Before SHA-256 | After SHA-256 |
|---|---|---|---|
| `public/js/utils/settingsPopover.js` | Created | *(new)* | `448F16279F6DE235F3DC3BABDF6DA5E689DE13F541B5CDBA6CADAF0DD7E373D9` |
| `public/category.html` | Modified | `02E26EBE7CE56FAB708BC76B4F1BAD4914C94C429E0CC7992539B2D40D3FC009` | `E27ED4EECC68AF540000F188EFF9EF059EC41D66477747119DD13065CD0F695E` |
| `public/dashboard.html` | Modified | `A1B41D0CD981A3BD4B0531B49F4E116E15A4E94852CF801E40B7F71EB39F1BAD` | `7C6A7260CC9ED684EB8F165DCD54DF99112A3D626D2DC50038D8C3B10E8156BC` |
| `public/library.html` | Modified | `1D745FF3512A08E78EB881D630ABF8F30F1F2B82EC3210EC8B764D67F34C0060` | `81D70140FAF32C1CE09CA8BB0FD9C058999ED6F5614B3AF725CCCED09A2CC048` |
| `public/paper-details.html` | Modified | `BB5F1D2C7BFE237ED390EF0EBC7AC23F0A0DBF9B563C7EE2FD29B1B3DB64CCDE` | `86804C0C164FED38C51BC63955269C4D6A2A7E1E5E255C63665C42044F987618` |
| `public/manage-categories.html` | Modified | `25F8C73FD973BADC9BDC458F3EA7E53FE919B2667CF4B2F86F5043CE0AB4D9BF` | `BF4703C5C9A65842F10373F73C5724F93499F1AF46AEFA07F50DCB90C1D2EB32` |
| `server.js` | Modified | `AAF70D17FB3159293B033FCC129B422ED32F306DD5A06D2D243A04D7FDE80232` | `8A16984DE078B909DD8160B75EF79C6F3E54DCA2DE659B56DBA87242B7532EFD` |
| `tests/security-headers-cors.test.js` | Modified | `9EF22B07F979D2ED90C4BCA05BDD900B0A9D55901FEC8E8501F241509726835D` | `B9A3FD1E46B348BDD037BCD443F1556AEDB5540CBF82F5567C8C12663A0EFF36` |
| `tests/mobile-shell.test.js` | Modified | `C785BD47291723F20FE3F6CA8E7FB2C6B50B9365E15C4A6C022EC485B04FE224` | `24A33984AA16A686FBAD3029EF1E66D76BFF67C94386F4A8C32C89E72CF6D579` |
| `docs/operations/mongodb-backup-recovery-runbook.md` | Created | *(new)* | `FB2DE666CA6BA7D2A4ECEDA721628748008A48BB0CB7C26DA225DB3CB4F9D5F6` |
| `docs/operations/staging-deployment-smoke-runbook.md` | Created | *(new)* | `182076193C21CEC6D186ECE3931BE0191843F5BED25CC998EE3742011E22A6CC` |

---

## 2. Inline Script Extraction Mapping & CDN Pinning
- Extracted the identical settings-dropdown popover IIFE from `category.html:369–406`, `dashboard.html:46–63`, `library.html:46–63`, and `paper-details.html:107–139` into `public/js/utils/settingsPopover.js` and replaced each inline block with `<script src="js/utils/settingsPopover.js"></script>` in the exact original DOM position.
- Pinned `@tabler/icons-webfont@latest` to `@tabler/icons-webfont@3.31.0` across `category.html`, `dashboard.html`, `library.html`, `manage-categories.html`, and `paper-details.html`.

---

## 3. CSP Report-Only Policy & Rationale (`server.js`)
- `reportOnly: true` (emits `Content-Security-Policy-Report-Only`; `Content-Security-Policy` is **not** set).
- Directives:
  - `default-src 'self'`
  - `script-src 'self'` (no `'unsafe-inline'` scripts)
  - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net` (`'unsafe-inline'` retained for existing HTML `style="..."` attributes and JS `.style.*` updates)
  - `font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net`
  - `img-src 'self' data:`
  - `connect-src 'self'`
  - `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`, `form-action 'self'`

---

## 4. Runbook Summaries
- **`docs/operations/mongodb-backup-recovery-runbook.md`:** Documents Atlas snapshot/PITR capabilities vs. unconfigured/untested current status, isolated-cluster restore procedure, integrity checks, and failure scenarios. Explicitly states no backup or restore has been tested yet.
- **`docs/operations/staging-deployment-smoke-runbook.md`:** Documents Step 6B staging checklist (dedicated staging DB, env vars, staging OAuth callback, HTTPS/cookies, `/api/health` vs `/api/health/ready` disconnect/recovery, CSP report-only browser check, CSRF, CRUD, two-account isolation, Step 4 `T_stop` + 35m dual-verify, and rollback).

---

## 5. Verification Results
- **Targeted CSP/header/popover tests (`node --test tests/security-headers-cors.test.js`):** **`4 / 4` passed** (`0` failed).
- **Mobile shell tests (`node --test tests/mobile-shell.test.js`):** **`36 / 36` passed** (`0` failed).
- **Full offline test suite (`node --test tests/*.test.js`):** **`643 / 643` passed** (`0` failed, `0` skipped).
- **Production dependency audit (`npm audit --omit=dev`):** `found 0 vulnerabilities`.

---

## 6. Known CSP Limitations & Outstanding Step 6B Browser Verification
- **Known limitations:** `style-src` retains `'unsafe-inline'` due to inline `style="..."` attributes; `img-src` currently permits `'self' data:` only, so Google OAuth user profile photos (`#user-avatar` in `profile.js`) from `*.googleusercontent.com` may generate `img-src` reports in `reportOnly` mode.
- **Required in Step 6B (live staging browser):** Load all 9 HTML pages in a live browser, verify `@tabler/icons-webfont@3.31.0` loads cleanly, inspect `Content-Security-Policy-Report-Only` console reports (including `#user-avatar` origins), and verify zero functional regressions before ever considering CSP enforcement.
- **Scope confirmation:** No staging/production deployment occurred, no Phase C cleanup occurred, and all pre-existing user changes and Steps 1–5 remain intact.
