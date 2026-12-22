# It Takes A Village

A shared caregiver log for tracking feeds, sleep, diapers, pumping, health, notes, and appointments. Send each caregiver their own invite link so everyone helping with your baby sees the same log.

## Features

- **Quick logging** — Feed, sleep, diaper, and pump entries with modal forms
- **Live status** — See when baby last ate, slept, or had a diaper change
- **Due reminders** — Feed, nap and pump reminders, in the app and as iPhone notifications or Lock Screen timers
- **Weekly stats** — Feeds-per-day and sleep charts for the last 7 days
- **Data export** — CSV download, clipboard copy, and printable summary for pediatrician visits
- **Growth tracking** — Weight (kg), height (cm), and head circumference (cm) in one Growth log
- **Milestones** — Developmental checklist with custom milestones
- **Health tracking** — Temperature and medication (weight lives under Growth)
- **Handover notes** — Text notes with photo uploads
- **Appointments** — Upcoming pediatrician visits and vaccinations
- **Supply alerts** — Flag low supplies and mark as restocked
- **Diaper details** — Optional colour and consistency for dirty diapers
- **History** — 7-day activity timeline
- **Real-time** — Convex reactive queries keep all caregivers in sync
- **PWA** — Installable on mobile home screen
- **Language** — English and 中文

<img src="https://github.com/user-attachments/assets/2ddd1803-c6cd-42b8-b39f-6643e60e8888" width="250"> <img src="https://github.com/user-attachments/assets/336b85ba-4400-4475-a113-ee695472b4be" width="250"> <img src="https://github.com/user-attachments/assets/28a5739b-8b0e-4545-9c98-376ec0fb9fe3" width="250">

Growth measurements (weight, height, head circumference) are logged only under **Profile → Growth**. Units are metric: **kg** and **cm**. Legacy inch values (if any) are converted ×2.54 on migration / display.

## Getting Started

```bash
npm install
npx convex dev   # in one terminal
npm run dev      # in another terminal
```

Open [http://localhost:3000](http://localhost:3000) to test locally. This address only works on your machine, so don't send it to anyone.

To use the app with caregivers, go to the live app at [takesavillage.co](https://takesavillage.co), create a village, then open **Settings → Share link & QR** and send each caregiver their own invite link.

## Production

- **Live app:** https://takesavillage.co
- **Support:** https://takesavillage.co/support
- **Privacy policy:** https://takesavillage.co/privacy
- **Convex:** https://zealous-hound-234.convex.cloud
- **Fallback:** https://it-takes-a-village.vercel.app
- **App Store listing pack:** [STORE.md](./STORE.md)

See [DEPLOYMENT.md](./DEPLOYMENT.md) for env vars, deploy commands, and Vercel/GitHub setup.

### iOS App Store (Capacitor)

The iOS app wraps the production site in a Capacitor WebView (`com.ittakesavillage.app`). See **[IOS.md](./IOS.md)** for Xcode open/archive steps. Quick start:

```bash
npm run cap:sync
npm run cap:open:ios
```

## How memory works

Data is split between the Convex backend (shared, durable) and the browser (per-device convenience).

### Backend persistence (Convex)

All caregiver activity is stored in Convex and scoped by **tracker**. Each tracker is one family’s log:

- Feeds, sleep, diapers, pumps, health entries, notes, appointments, and supply alerts all include a `trackerId`
- Queries always filter by `trackerId`, so families never see each other’s data
- Returning to the same tracker URL (`/tracker/<secret-link>`) loads the full history for that family

### Device memory (localStorage)

On each device, the app remembers:

| Key | Purpose |
|-----|---------|
| `lastVisitedTracker` | Last tracker URL visited — powers **Continue with [baby name]** on the landing page |
| `caregiver:<secret-link>` | Which caregiver you selected, scoped per tracker (so multiple families on one phone don’t clash) |

Caregiver choice is **not** synced across devices. A personal invite link sets the caregiver on that phone.

## Multiple families

Each village is a **separate, isolated family**:

1. The parent signs in (Apple, Google or email) and creates the village
2. A unique 16-character secret link is generated (`nanoid`)
3. Caregiver names are stored on that village only
4. Send each caregiver their own invite link from **Settings → Share link & QR**, and only to people who should see that baby’s log

### Security model (by design)

- **Owner sign-in** — Only the signed-in owner can manage caregivers and village details
- **Caregivers need no account** — They open their personal invite link
- **Link = key** — The secret link is what protects a family’s log, so treat links like passwords and don’t post them publicly
- **Rotating the link** — Removing a caregiver can make a new village link, so the old one stops working

## Stack

- Next.js 16 + React 19
- Convex (backend + real-time)
- Tailwind CSS 4

## Reminders

Set up in **Settings → Reminders**, or during new-village setup:

- By interval (feeds, time awake between naps, pumps) or by a daily schedule
- Home shows what is coming up or overdue
- On iPhone: notifications before something is due, Lock Screen timers, or both
- Notifications count from the last entry logged, including when a village uses a schedule
