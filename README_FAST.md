# NetMirror — Quick Reference (Local, Responsive Player, Seasons & Vercel Deploy)

## 1. Run Locally (PC, Mobile & TV Test)
```cmd
cd "C:\Users\DhairyaKumar\OneDrive\Backups\project\Netmirror"
npm.cmd install
npm.cmd run dev
```
- **PC:** `http://localhost:3000`
- **Mobile / TV (same Wi-Fi):** Run `ipconfig` to find IPv4 address, then open `http://<YOUR-PC-IP>:3000` (dev server binds to `0.0.0.0` via `package.json`).
- **Environment variables:** `.env.local` is already configured locally with your Firebase keys (ignored by `.gitignore`).

---

## 2. Deploy Live to Vercel
### Option A — Vercel CLI
```cmd
npx -y vercel login
npx -y vercel link
npx -y vercel --prod
```
Select **Link to existing project → `netmirror`** when prompted.

### Option B — GitHub Auto-Deploy
Push all updated files (`next.config.mjs`, `lib/video.ts`, `components/VideoPlayer.tsx`, `components/MovieCard.tsx`, `app/watch/[id]/page.tsx`, `app/admin/**`) to your connected GitHub repository (`main` branch).

### Required Vercel Environment Variables
Ensure these 6 keys (from `.env.local.example`) are set in **Vercel → Project Settings → Environment Variables**:
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`

---

## 3. Device-Adaptive Player & Netflix-Style Seasons
- **Player (`components/VideoPlayer.tsx`):**
  - Uses Google Drive `/preview` embed for Drive links and `ReactPlayer` for YouTube/direct MP4/other links.
  - Non-overlapping top bar above the player (prevents mobile control collapse).
  - **Auto Ratio Mode:** Automatically adapts to Mobile Portrait (`16:9`), Mobile Landscape (`100dvh`), Tablet, PC, and Smart TV.
  - **Manual Ratio Switcher:** Cycle `Auto` → `16:9` → `21:9` → `4:3` → `Fill` (saved per device in `localStorage`).
- **Admin Seasons & Episodes (`app/admin/edit/[id]/page.tsx`):**
  - Add/Edit/Delete Seasons separately (`seasonsMeta`), and Add/Upload/Edit/Delete Episodes under each season.