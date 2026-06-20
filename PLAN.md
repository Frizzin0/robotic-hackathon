# RescueGrid — Architecture Plan

## Concept

At a crowded event (concert, festival), someone needs urgent medical help.
Drones patrolling the perimeter detect distress from overhead video and flash to mark a rescue corridor. Ground rescuers extract the person to a safe place, and a SkyEu delivery drone then routes a medikit to that safe place — all without ever flying over the crowd.

---

## Core Loop

```
Drones (video stream)
        │
        ▼
Custom Distress Detection Model
        │
        ▼
AI Orchestrator
    ├──► Perimeter drones flash + form rescue corridor
    ├──► Rescuers extract person to safe place
    ├──► SkyEu drone delivers medikit to safe place
    └──► Dashboard (retro-punk) updates map in real time
```

---

## Components

### 1. Drone Perception Layer

- Drones stream live overhead video to the backend
- Frames are fed into our **custom distress detection model** (see below)
- Each drone reports its own GPS position alongside video
- Multiple drones provide overlapping coverage; orchestrator deduplicates alerts

**Why not Interhuman AI here:**
Interhuman AI requires face-level zoom + audio for sentiment — incompatible with overhead drone footage.
We build our own aerial distress model instead.

---

### 2. Custom Distress Detection Model

**Input:** overhead video frames (drone POV)

**What to detect:**
| Signal | Visual cue |
|---|---|
| Person down | Horizontal body posture, others crouching around |
| Crowd gathering | Abnormal density convergence at a point |
| Waving for help | Repeated arm raise above head |
| Unusual movement | Sudden stillness or erratic motion vs. baseline crowd flow |

**Approach (hackathon-feasible):**

- **Pose estimation**: MediaPipe Pose or YOLOv8-pose on each frame
- **Anomaly rule engine**: rule-based classifier on pose keypoints (person lying down = keypoints below hip threshold, arms up = wrists above head)
- **Fallback**: Fine-tuned YOLOv8 on synthetic + public crowd datasets for "fallen person" class

**Output:** `{ distress: bool, confidence: float, location: {x, y} }` mapped to venue grid coordinates

---

### 3. AI Orchestrator

Receives distress signals from all drones and decides:

1. **Validate** — confirm signal across ≥2 drone feeds or confidence > threshold
2. **Locate** — triangulate exact distress point on venue map
3. **Plan rescue corridor** — compute path from nearest venue entry to distress point, staying on the perimeter (never cutting through crowd zone)
4. **Dispatch**:
    - Command nearest perimeter drones to fly to corridor waypoints and flash
    - Command SkyEu drone to carry medikit from nearest rescue station to the perimeter point closest to distress

**Tech**: Python agent, rule-based with confidence thresholds. Claude API optional for reasoning about intervention type.

---

### 4. Drone Response (replaces Robot Controller)

When a rescue corridor is triggered:

- **Perimeter drones** fly to pre-computed waypoints along the corridor boundary
- Drones **activate LED strobe** to visually mark the safe path for rescuers on the ground
- Drones hold position until human rescuers reach the person or operator clears the alert

**Guardrail — no-fly zone over crowd:**

- Venue crowd area defined as a polygon (geofence)
- All drone path planning routes exclusively within the **perimeter zone** (outside the polygon)
- Hard constraint enforced at the Cyberwave platform level AND in the orchestrator path planner
- Any command that would route a drone inside the crowd polygon is rejected with a fallback to nearest valid perimeter point

```
┌─────────────────────────────────┐
│  Venue                          │
│  ┌───────────────────────────┐  │
│  │   ⛔ NO-FLY ZONE (crowd) │  │
│  │                           │  │
│  │          ✖ distress       │  │
│  │                           │  │
│  └───────────────────────────┘  │
│  ← 🚁 drones flash here (perimeter) │
└─────────────────────────────────┘
```

---

### 5. SkyEu Delivery Drone — **required component**

**Role**: Delivers the light medikit to the **safe place** where rescuers have moved the person. This is the mandatory SkyEu drone in our stack.

**Key design insight — why this is safe:**
The drone never flies over the crowd to reach a person on the ground. Instead:

1. Distress detected → rescue corridor lit by perimeter drones
2. Ground rescuers reach the person and **extract them to a designated safe place** (cleared zone on the perimeter / triage point)
3. **Only then** the SkyEu drone flies a clear perimeter path to that safe place and delivers the medikit
4. The person is now in an open, crowd-free area → drone delivery is safe and unobstructed

This turns the no-fly-over-people guardrail from a limitation into the core of the rescue protocol: **move the human to safety first, deliver supplies second.**

**Flow:**

1. Orchestrator identifies distress location → lights rescue corridor
2. Rescuers extract person to nearest **safe place** (triage point on perimeter)
3. Operator/orchestrator confirms person is at safe place → dispatches SkyEu drone
4. SkyEu drone flies perimeter path from medikit station to the safe place
5. Servo trigger (Arduino) releases medikit payload on arrival

**Safe places**: 4–6 designated triage points around the venue perimeter, in crowd-free zones.

**SkyEu HIL integration:**

- Computer vision + orchestrator confirms person at safe place → sends HTTP command to Arduino
- Arduino triggers servo → medikit payload released
- Satisfies the full Hardware-in-the-Loop loop required by the SkyEu track

---

### 6. Dashboard — **retro-punk style (Devpunks track)**

Real-time web UI for event security / first responders, styled as a **retro-punk command terminal** — this aesthetic is our Devpunks track entry.

**Retro-punk visual direction:**

- CRT / terminal aesthetic: scanlines, phosphor-green or amber glow, slight screen curvature/flicker
- Monospace typeface (e.g. VT323, IBM Plex Mono), ASCII-art header/logo
- Neon-on-dark palette: black background, neon green / magenta / cyan accents
- Glitch transitions on alerts, blinking "INCOMING" banners, typewriter text for the event log
- "80s mission-control / cyberdeck" framing — feels like a hacker's emergency ops console

**Map view:**

- Venue floorplan rendered as a wireframe / vector grid (retro radar look)
- Crowd zone polygon (no-fly area) shaded with hatch pattern
- Safe places marked (triage pins)
- Active drones with live positions + heading (blinking radar blips)
- Distress alert: pulsing red marker + glitch effect at detected location
- Rescue corridor: animated highlighted perimeter path
- SkyEu drone delivery route to safe place

**Side panel:**

- Live camera feeds from nearest drones (with CRT overlay)
- Distress confidence score + detection evidence
- Event log: typewriter-style scrolling terminal feed (timestamp, location, action taken)
- Manual override controls styled as chunky retro buttons / toggle switches

**Tech:** FastAPI + WebSockets backend, vanilla JS + Canvas frontend; CSS for CRT/scanline effects (or a lightweight lib like NES.css / custom shaders)

---

## Tech Stack

| Layer            | Tech                                                     |
| ---------------- | -------------------------------------------------------- |
| Backend          | Python + FastAPI                                         |
| Detection model  | MediaPipe Pose + rule-based classifier (YOLOv8 fallback) |
| Orchestrator     | Python agent (+ Claude API for reasoning)                |
| Drone control    | Cyberwave SDK / API                                      |
| Payload drop     | pyserial → Arduino → servo (SkyEu kit)                   |
| Frontend         | Vanilla JS + Canvas / Leaflet.js                         |
| Real-time        | WebSockets                                               |
| Drone simulation | Cyberwave platform (if real drones unavailable)          |

---

## Guardrails Summary

| Rule                                  | Enforcement                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| Drones never fly over crowd           | Geofence polygon, rejected at path planner level                                    |
| Drones only on perimeter              | All waypoints constrained to perimeter zone                                         |
| Medikit delivered only to safe place  | SkyEu drone dispatched only after person confirmed extracted to crowd-free triage point |
| Alert validation                      | Require ≥2 drone confirmation or confidence > 0.85 before triggering response       |

---

## Prize Track Coverage

| Track             | How we qualify                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Cyberwave**     | Drones controlled via Cyberwave platform; uses UGV/drone hardware + credits                                                 |
| **Interhuman AI** | Custom model inspired by their signal taxonomy; potential integration for ground-level camera (face zoom) at rescue station |
| **SkyEu**         | **Required** SkyEu drone delivers medikit to safe place; full HIL loop: vision → orchestrator → Arduino servo → payload drop |
| **Devpunks**      | **Retro-punk command terminal dashboard** (CRT/scanline cyberdeck aesthetic) for autonomous drone first-response            |

---

## Build Order (time-boxed for today)

| Priority | Module                       | Owner    | Notes                          |
| -------- | ---------------------------- | -------- | ------------------------------ |
| 1        | Detection model (pose rules) | AI       | Fastest to ship; use MediaPipe |
| 2        | Dashboard skeleton + map     | Frontend | Venue map + drone markers      |
| 3        | WebSocket real-time updates  | Backend  | Connects model → dashboard     |
| 4        | Cyberwave drone integration  | Backend  | Use simulator first            |
| 5        | SkyEu Arduino servo trigger  | Hardware | pyserial + HTTP endpoint       |
| 6        | Orchestrator logic           | AI       | Path planning + dispatch       |
| 7        | Demo polish + narrative      | All      | Script the 2-min demo          |
