# App Store Connect — listing pack

Paste-ready copy for **It Takes A Village**. Update screenshots from TestFlight while you test.

| Field | Value |
|-------|--------|
| **Bundle ID** | `com.ittakesavillage.app` |
| **App name** | It Takes A Village |
| **Privacy Policy URL** | https://takesavillage.co/privacy |
| **Support URL** | https://takesavillage.co/support |
| **Marketing URL** (optional) | https://takesavillage.co |

---

## Subtitle (30 characters max)

Shared baby care log

## Promotional text (170 characters max; editable anytime)

One shared log for everyone helping with the baby — feeds, sleep, diapers, and more. Caregivers use a link; no account required.

## Description

It Takes A Village is a shared caregiver log for the people looking after your baby.

Parents create a village and share a link or QR code. Caregivers open it and start logging — no sign-up needed for day-to-day care.

Log feeds, sleep (including live timers), diapers, pumping, growth, health notes, and small moments. Everyone sees the same timeline so handovers stay clear.

Built for real households: switch who you’re logging as, edit or delete entries, and keep reminders on track for feeds and pumps.

Privacy: care data stays in your village. We don’t sell it or use it for ads. Full details: https://takesavillage.co/privacy

Operated by Shuting Yow in Singapore.

## Keywords (100 characters max, comma-separated)

baby,caregiver,tracker,feed,sleep,diaper,pump,newborn,nanny,family

## What’s New (first public release)

First release. Shared logging for feeds, sleep, diapers, pumping, growth, and notes — with live sleep timers and caregiver-friendly links.

---

## App Privacy (nutrition labels)

Declare data **linked to the user**, used for **App Functionality**, **not used for tracking**:

| Data type | Collect? | Linked | Tracking | Notes |
|-----------|----------|--------|----------|-------|
| Health & Fitness | Yes | Yes | No | Feeds, sleep, diapers, pump, growth, health notes |
| Photos | Yes | Yes | No | Optional entry / profile photos |
| User ID | Yes | Yes | No | Apple/Google/email sign-in for owners |
| Device ID | Yes | Yes | No | APNs / Live Activities |
| Crash Data | Yes | Yes | No | Sentry stack traces; not care-log contents |
| Contact Info / Location / Advertising / Other Analytics | No | — | — | |

Native privacy manifest: `ios/App/App/PrivacyInfo.xcprivacy` (must stay aligned).

---

## Age rating (questionnaire hints)

- No unrestricted web browsing, gambling, or frequent mature themes.
- Medical/treatment information: infrequent / mild (growth, meds, health notes as caregiver logs — not a clinical device).
- User-generated content: care logs and optional photos within a private village.

Answer the ASC questionnaire honestly; adjust if Apple’s form wording differs.

---

## Screenshot shot list (capture on TestFlight)

Canvas 1206 × 2622 px (use 1320 × 2868 if App Store Connect rejects it). Background `#FAF8F5`, headline `#3D3530` near the top. Export PNG, no transparency. Shots 1–3 matter most. Shots 8–10 can go in any order.

| # | Screen | Headline | Subtitle |
|---|--------|----------|----------|
| 1 | Home | One log for everyone who helps | Feeds, sleep, diapers, pumps |
| 2 | Settings → Share link & QR | Each caregiver gets their own link | No sign-in needed |
| 3 | Feed log sheet | Log a feed in a few taps | |
| 4 | Today, timeline view | See what happened today | Feeds, naps and diapers by time |
| 5 | Lock Screen timers | Time since last feed, on your Lock Screen | |
| 6 | Weekly | The week at a glance | Feeds and sleep, last 7 days |
| 7 | Profile menu | Notes, growth and health in one place | |
| 8 | Growth, weight chart | Track weight, height and head size | Logged by anyone helping |
| 9 | Milk stash overview (total and bag count) | Keep track of frozen milk | Bags, amounts and dates |
| 10 | Schedule, with the NOW line | Set the day’s schedule | Reminders follow from it |

Before using shot 10: notifications currently count from the last entry logged, not from the schedule times.

Capture: light mode, 9:41, full battery and signal. Use a demo village (no real names, photos or invite links).

The iOS project still includes iPad, so App Store Connect will also ask for a 13" iPad shot unless the app is switched to iPhone-only.

---

## Submit checklist

- [ ] New TestFlight build with Google/Apple sign-in returning to the app (not stuck on Convex)
- [ ] Support URL live: https://takesavillage.co/support  
- [ ] Privacy URL live: https://takesavillage.co/privacy  
- [ ] App Privacy labels match table above  
- [ ] Screenshots uploaded  
- [ ] Review notes (optional): demo village link if Review needs one; explain caregivers use shared link without login  
