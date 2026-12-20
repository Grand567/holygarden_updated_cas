/**
 * Holy Garden EMIS — Unified Notification Hub
 * Handles:
 * 1. Mobile OS Status Bar Push Notifications (with School Logo)
 * 2. Strict Multi-Level Targeting Engine (School-wide, Class-only, Student-only)
 * 3. 6:00 PM Daily Homework Batch Digest (Consolidates 7-8 subject tasks into 1 alert)
 * 4. Online / Offline Internet Connection Sync
 * 5. Real-Time Event Listening via Supabase
 */

import supabase from "./supabase.js";
import { getLocalToday, escapeHtml } from "./shared.js";

// Normalize class names (e.g. "Class 5", "Grade 5", "5" -> "5")
export function normalizeClass(c) {
  if (!c) return "";
  return String(c)
    .trim()
    .toLowerCase()
    .replace(/\b(class|grade|sec|section)\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

// Audio tone synthesizer for notification chime
export function playNotificationChime() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";

    // Two-tone bell ding (880 Hz -> 660 Hz)
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(660, ctx.currentTime + 0.15);

    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.6);
  } catch (e) {
    console.warn("[NotificationHub] Audio unavailable:", e);
  }
}

// Deduplication cache to prevent duplicate alerts from dual inserts (messages + notifications)
const _recentDispatchedNotifs = new Set();
function isNotificationThrottled(tag, title, body) {
  const key = tag || `${title}:::${body}`;
  return _recentDispatchedNotifs.has(key);
}
function markNotificationThrottled(tag, title, body) {
  const key = tag || `${title}:::${body}`;
  _recentDispatchedNotifs.add(key);
  setTimeout(() => _recentDispatchedNotifs.delete(key), 60000); // 1 minute deduplication window
}

// Request System Notification permission from user
export async function requestNotificationPermission() {
  let granted = false;

  // 1. Capacitor Native LocalNotifications (Android / iOS)
  try {
    const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
    if (LocalNotifications && typeof LocalNotifications.requestPermissions === "function") {
      const perm = await LocalNotifications.requestPermissions();
      if (perm && (perm.display === "granted" || perm.receive === "granted")) {
        granted = true;
      }
    }
  } catch (e) {
    console.warn("[NotificationHub] Native permission error:", e);
  }

  // 2. Web Notification API (Browser / PWA)
  if (typeof window !== "undefined" && "Notification" in window) {
    if (Notification.permission === "granted") {
      granted = true;
    } else if (Notification.permission !== "denied") {
      try {
        const res = await Notification.requestPermission();
        if (res === "granted") granted = true;
      } catch (e) {
        console.warn("[NotificationHub] Web permission error:", e);
      }
    }
  }

  return granted;
}

export function promptNotificationPermissionBanner() {
  if (typeof window === "undefined") return;
  // If running on native platform and permission already granted, don't show banner
  if (window.Capacitor?.isNativePlatform && window.Capacitor.isNativePlatform()) {
    requestNotificationPermission();
    return;
  }
  if (!("Notification" in window)) return;
  if (Notification.permission !== "default") return;
  if (typeof document === "undefined" || !document.body) return;
  if (document.getElementById("notif-permission-banner")) return;
  if (sessionStorage.getItem("notif_perm_banner_dismissed")) return;

  const banner = document.createElement("div");
  banner.id = "notif-permission-banner";
  banner.style.cssText = "position:fixed; bottom:72px; left:1rem; right:1rem; max-width:440px; margin:0 auto; background:#1e1b4b; color:white; padding:1rem 1.25rem; border-radius:16px; box-shadow:0 10px 25px rgba(0,0,0,0.3); z-index:99999; display:flex; align-items:center; gap:1rem; animation: slideUp 0.3s ease; border:1px solid rgba(255,255,255,0.15);";
  banner.innerHTML = `
    <div style="background:rgba(255,255,255,0.15); width:42px; height:42px; border-radius:12px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
      <img src="512.png" style="width:28px; height:28px; object-fit:contain;" alt="Seal">
    </div>
    <div style="flex:1;">
      <div style="font-weight:800; font-size:0.9rem; margin-bottom:0.2rem;">Enable Status Bar Notifications</div>
      <div style="font-size:0.75rem; opacity:0.85; line-height:1.3;">Get instant school notices, exam routines, direct messages, and daily homework digests.</div>
      <div style="display:flex; gap:0.5rem; margin-top:0.6rem;">
        <button id="btn-allow-notif" style="background:#4f46e5; color:white; border:none; padding:0.35rem 0.85rem; border-radius:8px; font-weight:700; font-size:0.75rem; cursor:pointer;">Enable Now</button>
        <button id="btn-later-notif" style="background:transparent; color:#cbd5e1; border:1px solid rgba(255,255,255,0.2); padding:0.35rem 0.65rem; border-radius:8px; font-size:0.75rem; cursor:pointer;">Later</button>
      </div>
    </div>
  `;
  document.body.appendChild(banner);

  document.getElementById("btn-allow-notif")?.addEventListener("click", async () => {
    try {
      const granted = await requestNotificationPermission();
      if (granted) {
        banner.remove();
        showSystemStatusBarNotification({
          title: "🎉 Notifications Enabled!",
          body: "You will now receive Holy Garden School status bar notifications."
        });
      } else {
        banner.remove();
      }
    } catch (e) {
      banner.remove();
    }
  });

  document.getElementById("btn-later-notif")?.addEventListener("click", () => {
    sessionStorage.setItem("notif_perm_banner_dismissed", "1");
    banner.remove();
  });
}

// Dispatch notification to Device Status Bar
export async function showSystemStatusBarNotification({
  title,
  body,
  tag,
  data = {},
  icon = "512.png",
  badge = "96.png"
}) {
  if (isNotificationThrottled(tag, title, body)) {
    return true;
  }

  // 0. Direct Native Android Status Bar (instant NotificationManagerCompat, zero AlarmManager delay)
  try {
    const HolyGardenNative = window.Capacitor?.Plugins?.HolyGardenNative;
    if (HolyGardenNative && typeof HolyGardenNative.showNotification === "function") {
      const res = await HolyGardenNative.showNotification({
        title: title || "Holy Garden EMIS",
        body: body || "",
        tag: tag || "hg-emis-" + Date.now(),
        data: {
          url: window.location.href,
          timestamp: String(Date.now()),
          ...data
        }
      });
      if (res && res.posted) {
        markNotificationThrottled(tag, title, body);
        playNotificationChime();
        if ("vibrate" in navigator) {
          try { navigator.vibrate([200, 100, 200]); } catch (e) {}
        }
        console.log("[NotificationHub] Posted to Android status bar via HolyGardenNative:", title);
        return true;
      }
    }
  } catch (nativeErr) {
    console.warn("[NotificationHub] HolyGardenNative showNotification fallback:", nativeErr);
  }

  // 1. Capacitor Native LocalNotifications (Fallback for iOS or older Android bridges)
  try {
    const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
    if (LocalNotifications && typeof LocalNotifications.schedule === "function") {
      if (typeof LocalNotifications.checkPermissions === "function") {
        const permStatus = await LocalNotifications.checkPermissions();
        if (permStatus && permStatus.display !== "granted" && permStatus.receive !== "granted") {
          const reqStatus = await LocalNotifications.requestPermissions();
          if (!reqStatus || (reqStatus.display !== "granted" && reqStatus.receive !== "granted")) {
            return false;
          }
        }
      }
      // Ensure high-importance notification channel exists on Android 8+
      try {
        await LocalNotifications.createChannel({
          id: "hg_emis_alerts",
          name: "Holy Garden School Alerts",
          description: "School notices, direct messages, exam routines, and homework digests",
          importance: 5, // High: Heads-up banner + status bar icon + sound
          visibility: 1, // Public on lockscreen
          vibration: true,
          lights: true,
          lightColor: "#4f46e5"
        });
      } catch (chErr) {
        // Channel already registered
      }

      // Generate a valid positive 32-bit integer ID for Android notification manager
      let notifId = 1;
      if (data?.id) {
        const strId = String(data.id);
        let hash = 0;
        for (let i = 0; i < strId.length; i++) {
          hash = (hash * 31 + strId.charCodeAt(i)) & 0x7fffffff;
        }
        notifId = hash || 1;
      } else {
        notifId = (Date.now() & 0x7fffffff) || Math.floor(Math.random() * 1000000);
      }

      await LocalNotifications.schedule({
        notifications: [
          {
            title: title || "Holy Garden EMIS",
            body: body || "",
            id: notifId,
            channelId: "hg_emis_alerts",
            smallIcon: "ic_stat_holy_garden",
            iconColor: "#1e1b4b",
            schedule: { at: new Date(Date.now() + 800) },
            extra: {
              url: window.location.href,
              timestamp: Date.now(),
              ...data
            }
          }
        ]
      });
      markNotificationThrottled(tag, title, body);
      playNotificationChime();
      if ("vibrate" in navigator) {
        try { navigator.vibrate([200, 100, 200]); } catch (e) {}
      }
      console.log("[NotificationHub] Posted to mobile status bar via LocalNotifications:", title);
      return true;
    }
  } catch (capErr) {
    console.warn("[NotificationHub] LocalNotifications schedule failed, attempting web fallback:", capErr);
  }

  // 2. ServiceWorker Registration showNotification fallback (PWA / Mobile Chrome)
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.ready;
      if (registration && typeof registration.showNotification === "function") {
        await registration.showNotification(title, {
          body,
          icon, // School Seal Logo
          badge,
          tag: tag || "hg-emis-" + Date.now(),
          vibrate: [200, 100, 200],
          renotify: true,
          requireInteraction: false,
          data: {
            url: window.location.href,
            timestamp: Date.now(),
            ...data
          }
        });
        markNotificationThrottled(tag, title, body);
        playNotificationChime();
        return true;
      }
    }
  } catch (swErr) {
    console.warn("[NotificationHub] SW showNotification fallback:", swErr);
  }

  // 3. Standard Web Notification API fallback (Desktop browsers)
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, {
        body,
        icon,
        badge,
        tag: tag || "hg-emis-" + Date.now(),
        data
      });
      markNotificationThrottled(tag, title, body);
      playNotificationChime();
      return true;
    }
  } catch (nErr) {
    console.warn("[NotificationHub] Web Notification failed:", nErr);
  }

  return false;
}

let _registeredTapHandler = null;
let _tapListenersAttached = false;
let _activeNotificationSyncController = null;

function getTodayDatePair() {
  const now = new Date();
  const todayAd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const todayBs = getLocalToday();
  let resolvedAd = todayAd;
  if (typeof window !== "undefined" && window.NepaliFunctions?.BS2AD && todayBs) {
    try {
      const converted = window.NepaliFunctions.BS2AD(todayBs, "YYYY-MM-DD", "YYYY-MM-DD");
      if (converted && typeof converted === "string") resolvedAd = converted;
    } catch (_) {}
  }
  return { todayAd: resolvedAd, todayBs };
}

function isTimestampToday(isoStr, todayAd, todayBs) {
  if (!isoStr) return false;
  const s = String(isoStr);
  if (s.startsWith(todayAd) || (todayBs && s.startsWith(todayBs))) return true;
  const parsed = new Date(s);
  if (isNaN(parsed.getTime())) return false;
  const localAd = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
  return localAd === todayAd;
}

// Hook tap action listener on Android status bar notifications
export function initNotificationTapListener(onTap) {
  if (typeof onTap === "function") {
    _registeredTapHandler = onTap;
  }
  if (_tapListenersAttached) return;
  _tapListenersAttached = true;
  try {
    const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
    if (LocalNotifications && typeof LocalNotifications.addListener === "function") {
      LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
        console.log("[NotificationHub] Status bar notification tapped:", action);
        if (typeof _registeredTapHandler === "function") {
          _registeredTapHandler(action?.notification?.extra || {});
        }
      });
    }
    if (typeof window !== "undefined") {
      const HolyGardenNative = window.Capacitor?.Plugins?.HolyGardenNative;
      window.addEventListener("hgNativeNotificationTap", (ev) => {
        if (HolyGardenNative && typeof HolyGardenNative.getPendingTapExtra === "function") {
          HolyGardenNative.getPendingTapExtra().catch(() => {});
        }
        if (typeof _registeredTapHandler === "function" && ev?.detail) {
          _registeredTapHandler(ev.detail);
        }
      });
      if (HolyGardenNative && typeof HolyGardenNative.getPendingTapExtra === "function") {
        HolyGardenNative.getPendingTapExtra().then(extra => {
          if (extra && (extra.actionType || extra.id) && typeof _registeredTapHandler === "function") {
            setTimeout(() => {
              if (typeof _registeredTapHandler === "function") _registeredTapHandler(extra);
            }, 400);
          }
        }).catch(() => {});
      }
    }
  } catch (e) {
    _tapListenersAttached = false;
    console.warn("[NotificationHub] Failed to init notification tap listener:", e);
  }
}

// ============================================================
// RIGID TARGETING FILTERS (Zero Cross-Class / Cross-Student Leakage)
// ============================================================

/**
 * Checks if a notification strictly applies to a specific student/child.
 */
export function isNotificationTargetedToChild(notif, child, parentId = null) {
  if (!child || !notif) return false;
  const childClass = normalizeClass(child.class);
  const childId = String(child.id || "").trim().toLowerCase();
  const safeParentId = parentId ? String(parentId).trim().toLowerCase() : "";
  const targetType = String(notif.target_type || "").toLowerCase().trim();
  const targetVal = String(notif.target_value || notif.recipient_id || "").trim().toLowerCase();
  const recipientId = String(notif.recipient_id || notif.target_value || "").trim().toLowerCase();
  const targetValNorm = normalizeClass(notif.target_value || notif.recipient_id);

  const type = String(notif.type || "").toLowerCase().trim();

  // 1. HOMEWORK: Rigid Class Isolation ONLY
  if (type === "homework") {
    // Homework is strictly for that class
    if (targetType === "class") {
      return targetValNorm === childClass;
    }
    // If target_value holds the class
    if (targetValNorm === childClass) {
      return true;
    }
    return false; // Zero fallback to school-wide!
  }

  // 1.5 ATTENDANCE & HW TRACK: Student ID Match ONLY
  if (type === "attendance" || type === "hw_track" || type === "extra_attendance" || type === "extra_hw_track") {
    return targetVal === childId || recipientId === childId;
  }

  // 2. MARKS / CAS / WEEKEND TESTS: Student ID Match ONLY
  if (type === "mark" || type === "cas" || type === "extra_test") {
    if (targetType === "individual" || targetType === "student" || targetType === "parent") {
      return targetVal === childId || recipientId === childId;
    }
    if (targetType === "class") {
      return targetValNorm === childClass;
    }
    return targetVal === childId || recipientId === childId;
  }

  // 3. EXAM ROUTINE: Class Match
  if (type === "routine" || type === "exam") {
    if (targetType === "class" || !targetType) {
      return targetValNorm === childClass;
    }
    return false;
  }

  // 4. MESSAGES & INDIVIDUAL DIRECT NOTICES
  if (targetType === "individual" || targetType === "student" || targetType === "parent") {
    return targetVal === childId || recipientId === childId || (!!safeParentId && (targetVal === safeParentId || recipientId === safeParentId));
  }
  if (recipientId && (recipientId === childId || (!!safeParentId && recipientId === safeParentId))) {
    return true;
  }
  if (targetType === "class") {
    return targetValNorm === childClass;
  }
  if (targetType === "school" || targetType === "all" || targetType === "everyone" || targetType === "public") {
    return true; // Broadcast to everyone
  }

  // If target_value explicitly matches child ID or global broadcast keyword
  if (targetVal === "school" || targetVal === "all") {
    return true;
  }
  if (targetVal && targetVal === childId) {
    return true;
  }

  // Empty target types for notices/messages with no specific recipient
  if ((type === "notice" || type === "message") && !targetType && !targetVal && !recipientId) {
    return true;
  }

  return false;
}

/**
 * Checks if a notification applies to any of the parent's children.
 */
export function isNotificationTargetedToParent(notif, childrenList, selectedChild = null, parentId = null) {
  const effectiveParentId = parentId || (window.currentParent?.id || null);
  // Check against ALL children in the parent's enrolled list
  if (childrenList && childrenList.length > 0) {
    return childrenList.some(child => isNotificationTargetedToChild(notif, child, effectiveParentId));
  }
  if (selectedChild) {
    return isNotificationTargetedToChild(notif, selectedChild, effectiveParentId);
  }
  return false;
}

/**
 * Checks if a notification applies to a teacher.
 */
export function isNotificationTargetedToTeacher(notif, teacherId, teacherClasses = [], isAdmin = false) {
  if (!notif) return false;
  // Homework is for students/parents only, not for teacher notification alerts
  if (notif.type === "homework") return false;

  const targetType = String(notif.target_type || "").toLowerCase().trim();
  const targetVal = String(notif.target_value || notif.recipient_id || "").trim();
  const targetValNorm = normalizeClass(targetVal);
  const normTeacherClasses = (teacherClasses || []).map(c => normalizeClass(c));

  if (targetType === "school" || targetType === "all" || targetType === "everyone" || targetType === "public") return true;
  if (targetType === "teacher" || targetType === "staff") {
    return !targetVal || targetVal === String(teacherId);
  }
  if (notif.recipient_id === String(teacherId)) return true;

  if (targetType === "class") {
    if (isAdmin) return true;
    return normTeacherClasses.includes(targetValNorm);
  }

  // Exam routines for assigned classes
  if (notif.type === "routine" || notif.type === "exam") {
    if (isAdmin) return true;
    return normTeacherClasses.includes(targetValNorm);
  }

  if (notif.type === "notice" && targetType !== "individual" && targetType !== "student" && targetType !== "parent") return true;
  if (notif.type === "leave" && (isAdmin || notif.recipient_id === String(teacherId) || targetVal === String(teacherId))) return true;

  return false;
}

// ============================================================
// 5:00 PM DAILY HOMEWORK BATCH DIGEST & 6:00 PM HOMEWORK TRACK DIGEST
// ============================================================

/**
 * Evaluates today's homework for the child and dispatches a single
 * consolidated status bar notification if current local time >= 17:00 (5:00 PM).
 */
export async function checkAndDispatchEveningHomeworkDigest(childrenList) {
  if (!childrenList || childrenList.length === 0) return;

  const now = new Date();
  const currentHour = now.getHours();

  // Rigid requirement: Only trigger after 5:00 PM (17:00)
  if (currentHour < 17) {
    return;
  }

  const { todayAd, todayBs } = getTodayDatePair();
  const dateTargets = [...new Set([todayAd, todayBs].filter(Boolean))];
  const orFilter = dateTargets
    .map(d => `date.eq.${d},and(date.gte.${d}T00:00:00,date.lte.${d}T23:59:59)`)
    .join(",");

  for (const child of childrenList) {
    if (!child.class) continue;

    const digestKey = `hw_digest_sent_${child.id}_${todayAd}`;
    if (localStorage.getItem(digestKey) || (todayBs && localStorage.getItem(`hw_digest_sent_${child.id}_${todayBs}`))) {
      continue; // Already dispatched today
    }

    try {
      // Query today's homework across AD YYYY-MM-DD, BS YYYY-MM-DD, or TIMESTAMPTZ, then match class normalized
      const { data: allTodayHw, error } = await supabase
        .from("homework")
        .select("id, class, subject, task, date")
        .or(orFilter);

      if (error) {
        console.warn("[NotificationHub] Homework query error:", error);
        continue;
      }

      const normChildClass = normalizeClass(child.class);
      const hwItems = (allTodayHw || []).filter(h => normalizeClass(h.class) === normChildClass);

      if (hwItems.length > 0) {
        const subjects = [...new Set(hwItems.map(h => h.subject).filter(Boolean))].join(", ");
        const count = hwItems.length;

        // Post single consolidated status bar alert
        const fired = await showSystemStatusBarNotification({
          title: `📚 Today's Homework: ${child.name} (Class ${child.class})`,
          body: `${count} subject task${count > 1 ? "s" : ""} assigned: ${subjects}. Tap to review tasks.`,
          tag: digestKey,
          data: {
            actionType: "homework",
            childId: child.id,
            childClass: child.class
          }
        });

        if (fired) {
          localStorage.setItem(digestKey, "1");
          console.log(`[NotificationHub] 5 PM homework digest dispatched for ${child.name}`);
        }
      }
    } catch (e) {
      console.warn("[NotificationHub] Failed to evaluate homework digest:", e);
    }
  }
}

/**
 * Evaluates today's homework tracking completion status for the child and
 * dispatches a status bar notification if current local time >= 18:00 (6:00 PM).
 */
export async function checkAndDispatchEveningHomeworkTrackDigest(childrenList) {
  if (!childrenList || childrenList.length === 0) return;

  const now = new Date();
  const currentHour = now.getHours();

  // Rigid requirement: Only trigger after 6:00 PM (18:00)
  if (currentHour < 18) {
    return;
  }

  const { todayAd, todayBs } = getTodayDatePair();

  for (const child of childrenList) {
    if (!child.id) continue;

    const trackKey = `hw_track_sent_${child.id}_${todayAd}`;
    if (localStorage.getItem(trackKey) || (todayBs && localStorage.getItem(`hw_track_sent_${child.id}_${todayBs}`))) {
      continue; // Already dispatched today
    }

    try {
      const { data: rawStatusItems, error } = await supabase
        .from("hw_status")
        .select("id, status, created_at, homework(subject, date)")
        .eq("student_id", child.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (error) {
        console.warn("[NotificationHub] Homework track query error:", error);
        continue;
      }

      const statusItems = (rawStatusItems || []).filter(item => {
        const hwDate = String(item.homework?.date || "");
        return isTimestampToday(item.created_at, todayAd, todayBs) ||
          hwDate.startsWith(todayAd) ||
          (todayBs && hwDate.startsWith(todayBs));
      });

      if (statusItems.length > 0) {
        let done = 0;
        let incomplete = 0;
        let missed = 0;

        for (const item of statusItems) {
          const st = String(item.status || "").toLowerCase();
          if (st === "done" || st === "completed") done++;
          else if (st === "missed" || st === "absent") missed++;
          else incomplete++;
        }

        const summaryParts = [`${done} Done`];
        if (incomplete > 0) summaryParts.push(`${incomplete} Incomplete`);
        if (missed > 0) summaryParts.push(`${missed} Missed`);

        const fired = await showSystemStatusBarNotification({
          title: `✅ Homework Status: ${child.name}`,
          body: `Today's status: ${summaryParts.join(", ")}. Tap to view tracking details.`,
          tag: trackKey,
          data: {
            actionType: "hw_track",
            childId: child.id,
            childClass: child.class
          }
        });

        if (fired) {
          localStorage.setItem(trackKey, "1");
          console.log(`[NotificationHub] 6 PM homework track report dispatched for ${child.name}`);
        }
      }
    } catch (e) {
      console.warn("[NotificationHub] Failed to evaluate homework track digest:", e);
    }
  }
}

// ============================================================
// IMMEDIATE STATUS BAR DISPATCHER (Notices, Messages, Routines, Marks, Attendance)
// ============================================================

/**
 * Evaluates and dispatches status bar notification for a single item.
 */
export async function dispatchStatusBarNotificationForEvent(item, role, userContext) {
  if (!item) return;

  // Never dispatch individual homework alerts during daytime
  if (item.type === "homework") {
    // Homework alerts are handled exclusively by 5 PM digest
    return;
  }

  const shownKey = `notif_pushed_${item.id}`;
  if (localStorage.getItem(shownKey)) {
    return; // Already pushed to status bar
  }

  let shouldNotify = false;
  let notifTitle = "";
  let notifBody = item.body || item.content || "";
  let actionType = item.type || "info";

  if (role === "parent") {
    const children = userContext.children || [];
    shouldNotify = isNotificationTargetedToParent(item, children, userContext.selectedChild);

    if (shouldNotify) {
      if (item.type === "notice") {
        notifTitle = `📢 School Notice: ${item.title || "Announcement"}`;
        actionType = "notice";
      } else if (item.type === "attendance") {
        notifTitle = `⚠️ Attendance Alert: ${item.title || "Daily Attendance"}`;
        actionType = "attendance";
      } else if (item.type === "hw_track") {
        notifTitle = `✅ Homework Status: ${item.title || "Completion Report"}`;
        actionType = "hw_track";
      } else if (item.type === "routine" || item.type === "exam") {
        notifTitle = `📅 Exam Routine: ${item.title || "New Routine"}`;
        actionType = "routine";
      } else if (item.type === "mark" || item.type === "cas") {
        notifTitle = `🎓 Marks Published: ${item.title || "Assessment Update"}`;
        actionType = "mark";
      } else if (item.type === "message") {
        notifTitle = `✉️ School Message: ${item.subject || item.title || "Notice"}`;
        actionType = "message";
      } else if (item.type === "extra_attendance") {
        notifTitle = item.title || `⏱️ Extra Class Alert`;
        actionType = "extra_attendance";
      } else if (item.type === "extra_test") {
        notifTitle = item.title || `📝 Extra Class Test Result`;
        actionType = "extra_test";
      } else {
        notifTitle = item.title || "School Notification";
      }
    }
  } else if (role === "teacher") {
    const teacherId = userContext.id;
    const teacherClasses = userContext.classes || [];
    shouldNotify = isNotificationTargetedToTeacher(item, teacherId, teacherClasses);

    if (shouldNotify) {
      if (item.type === "notice") {
        notifTitle = `📢 Staff Notice: ${item.title || "Announcement"}`;
        actionType = "notice";
      } else if (item.type === "routine" || item.type === "exam") {
        notifTitle = `📅 Exam Routine Published: ${item.title || "Routine"}`;
        actionType = "routine";
      } else if (item.type === "leave") {
        notifTitle = `📋 Student Leave Application: ${item.title || "Pending Review"}`;
        actionType = "leave";
      } else if (item.type === "message") {
        notifTitle = `✉️ Message: ${item.subject || item.title || "Notice"}`;
        actionType = "message";
      } else {
        notifTitle = item.title || "School Notification";
      }
    }
  }

  if (shouldNotify && notifTitle) {
    // Atomically claim shownKey before async notification dispatch to prevent concurrent poll duplicates
    localStorage.setItem(shownKey, "1");
    let fired = false;
    try {
      fired = await showSystemStatusBarNotification({
        title: notifTitle,
        body: notifBody,
        tag: `status_notif_${item.id}`,
        data: {
          actionType,
          id: item.id,
          target_value: item.target_value
        }
      });
    } finally {
      // Release claim if notification was not delivered so next sync cycle can retry
      if (!fired) {
        localStorage.removeItem(shownKey);
      }
    }
  }
}

/**
 * Synchronize current logged in session to Android native layer for background workers
 */
export async function syncSessionToNative(sessionData) {
  try {
    const HolyGardenNative = window.Capacitor?.Plugins?.HolyGardenNative;
    if (HolyGardenNative && typeof HolyGardenNative.syncUserSession === "function") {
      const enriched = { ...sessionData };
      try {
        const { data } = await supabase.auth.getSession();
        if (data?.session) {
          enriched.accessToken = data.session.access_token || "";
          enriched.refreshToken = data.session.refresh_token || "";
        }
      } catch (authErr) {}
      await HolyGardenNative.syncUserSession(enriched);
      console.log("[NotificationHub] Session synced to Android Native layer:", enriched.role);
    }
  } catch (e) {
    console.warn("[NotificationHub] Native session sync error:", e);
  }
}

// ============================================================
// INTERNET CONNECTIVITY & SYNC LIFECYCLE
// ============================================================

export function initNotificationSync(role, getUserContext, onBadgeUpdate) {
  // Clean up any previous sync controller to prevent duplicate listeners/intervals
  if (_activeNotificationSyncController && typeof _activeNotificationSyncController.stop === "function") {
    try { _activeNotificationSyncController.stop(); } catch (_) {}
  }

  let authSubscription = null;
  // Keep native accessToken refreshed whenever Supabase refreshes JWT
  try {
    if (supabase?.auth?.onAuthStateChange) {
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        const HolyGardenNative = window.Capacitor?.Plugins?.HolyGardenNative;
        if (session?.access_token && HolyGardenNative && typeof HolyGardenNative.syncUserSession === "function") {
          HolyGardenNative.syncUserSession({
            accessToken: session.access_token || "",
            refreshToken: session.refresh_token || ""
          }).catch(() => {});
        }
      });
      authSubscription = data?.subscription || null;
    }
  } catch (e) {}

  // Function to run when internet is active or reconnected
  async function performInternetSync() {
    if (!navigator.onLine) return;
    const context = getUserContext ? getUserContext() : null;
    if (!context) return;

    try {
      // 1. Sync unread notifications from DB
      const lastCheck = localStorage.getItem(`last_notif_sync_${role}_${context.id}`) ||
        new Date(Date.now() - 24 * 3600000).toISOString();

      const { data: newNotifs } = await supabase
        .from("notifications")
        .select("*")
        .gt("created_at", lastCheck)
        .order("created_at", { ascending: false })
        .limit(25);

      if (newNotifs && newNotifs.length > 0) {
        for (const item of newNotifs) {
          await dispatchStatusBarNotificationForEvent(item, role, context);
        }
      }

      // 2. Sync unread messages
      const { data: newMsgs } = await supabase
        .from("messages")
        .select("*")
        .gt("created_at", lastCheck)
        .order("created_at", { ascending: false })
        .limit(25);

      if (newMsgs && newMsgs.length > 0) {
        for (const msg of newMsgs) {
          await dispatchStatusBarNotificationForEvent({
            ...msg,
            type: "message",
            title: msg.subject
          }, role, context);
        }
      }

      // 3. Sync school notices from notices table
      const { data: newSchoolNotices } = await supabase
        .from("notices")
        .select("*")
        .eq("is_active", true)
        .gt("created_at", lastCheck)
        .order("created_at", { ascending: false })
        .limit(25);

      if (newSchoolNotices && newSchoolNotices.length > 0) {
        for (const notice of newSchoolNotices) {
          await dispatchStatusBarNotificationForEvent({
            ...notice,
            type: "notice",
            target_type: "school",
            target_value: "all"
          }, role, context);
        }
      }

      // 4. For Parents: Evaluate 5:00 PM Homework Digest & 6:00 PM Homework Track Report
      if (role === "parent" && context.children) {
        await checkAndDispatchEveningHomeworkDigest(context.children);
        await checkAndDispatchEveningHomeworkTrackDigest(context.children);
      }

      // Update sync timestamp with 60s overlap window (notif_pushed_{id} handles deduplication)
      localStorage.setItem(`last_notif_sync_${role}_${context.id}`, new Date(Date.now() - 60000).toISOString());

      // Refresh in-app status bar badges
      if (onBadgeUpdate) onBadgeUpdate();
    } catch (e) {
      console.warn("[NotificationHub] Sync failed:", e);
    }
  }

  // Internet reconnection listener
  const onOnline = () => {
    console.log("[NotificationHub] Internet connected — syncing status bar notifications...");
    performInternetSync();
  };
  window.addEventListener("online", onOnline);

  // App visibility / foreground listener
  const onVisibilityChange = () => {
    if (!document.hidden) {
      performInternetSync();
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  // Background interval check every 30 seconds
  const intervalId = setInterval(performInternetSync, 30000);

  // Request notification permission first, then run initial sync so permission isn't still pending
  requestNotificationPermission().then(granted => {
    if (!granted && typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      setTimeout(promptNotificationPermissionBanner, 1500);
    }
    if (granted) {
      setTimeout(promptAndroidBatteryOptimizationTip, 4000);
    }
  }).finally(() => {
    performInternetSync();
  });

  const controller = {
    syncNow: performInternetSync,
    stop: () => {
      clearInterval(intervalId);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      try { authSubscription?.unsubscribe?.(); } catch (_) {}
      if (_activeNotificationSyncController === controller) {
        _activeNotificationSyncController = null;
      }
    }
  };
  _activeNotificationSyncController = controller;
  return controller;
}

// ============================================================
// FIREBASE CLOUD MESSAGING (FCM) REAL-TIME PUSH REGISTRATION
// ============================================================

let _fcmRegistered = false;

/**
 * Registers device with Firebase Cloud Messaging (via @capacitor/push-notifications)
 * and stores the token + targeting metadata in public.device_tokens.
 * Safe no-op on Web/Electron or when google-services.json is not yet configured.
 */
export async function initFcmPushRegistration(context = {}, onTap = null) {
  try {
    const PushNotifications = window.Capacitor?.Plugins?.PushNotifications;
    if (!PushNotifications || !window.Capacitor?.isNativePlatform?.()) {
      return false;
    }

    const userId = context.userId || context.id;
    if (!userId) return false;

    const saveToken = async (tokenValue) => {
      if (!tokenValue) return;
      try {
        localStorage.setItem("hg_fcm_token", tokenValue);
        const platform = window.Capacitor.getPlatform ? window.Capacitor.getPlatform() : "android";
        // Prefer SECURITY DEFINER RPC so shared-device FCM tokens cleanly reassign ownership across logins (QA-45)
        const { error: rpcErr } = await supabase.rpc("register_device_token", {
          p_token: tokenValue,
          p_platform: platform
        });
        if (rpcErr) {
          await supabase.from("device_tokens").upsert(
            {
              user_id: userId,
              role: String(context.role || "parent").toLowerCase(),
              token: tokenValue,
              platform,
              student_ids: Array.isArray(context.studentIds) ? context.studentIds : [],
              student_classes: Array.isArray(context.studentClasses) ? context.studentClasses : [],
              teacher_classes: Array.isArray(context.teacherClasses) ? context.teacherClasses : [],
              updated_at: new Date().toISOString()
            },
            { onConflict: "token" }
          );
        }
        console.log("[NotificationHub] FCM device token synced to Supabase.");
      } catch (dbErr) {
        console.warn("[NotificationHub] Failed to store FCM token:", dbErr);
      }
    };

    if (!_fcmRegistered) {
      _fcmRegistered = true;

      PushNotifications.addListener("registration", (token) => {
        saveToken(token?.value);
      });

      PushNotifications.addListener("registrationError", (err) => {
        console.warn("[NotificationHub] FCM registration error:", err);
      });

      PushNotifications.addListener("pushNotificationReceived", (notification) => {
        const data = notification?.data || {};
        const shownKey = data.id ? `notif_pushed_${data.id}` : null;
        if (shownKey && localStorage.getItem(shownKey)) return;
        showSystemStatusBarNotification({
          title: notification?.title || "Holy Garden EMIS",
          body: notification?.body || "",
          tag: data.id ? `fcm_${data.id}` : undefined,
          data
        }).then((fired) => {
          if (fired && shownKey) localStorage.setItem(shownKey, "1");
        });
      });

      PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
        const extra = action?.notification?.data || {};
        const tapFn = typeof onTap === "function" ? onTap : _registeredTapHandler;
        if (typeof tapFn === "function") {
          tapFn(extra);
        }
      });
    } else {
      const existingToken = localStorage.getItem("hg_fcm_token");
      if (existingToken) await saveToken(existingToken);
    }

    let perm = await PushNotifications.checkPermissions();
    if (perm?.receive === "prompt") {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm?.receive === "granted") {
      await PushNotifications.register();
      return true;
    }
    return false;
  } catch (e) {
    console.warn("[NotificationHub] FCM init skipped:", e);
    return false;
  }
}

export async function unregisterFcmToken() {
  try {
    const token = localStorage.getItem("hg_fcm_token");
    if (token) {
      await supabase.from("device_tokens").delete().eq("token", token);
      localStorage.removeItem("hg_fcm_token");
    }
  } catch (e) {
    console.warn("[NotificationHub] FCM unregister warning:", e);
  }
}

export function promptAndroidBatteryOptimizationTip() {
  try {
    if (typeof window === "undefined" || typeof document === "undefined" || !document.body) return;
    if (!window.Capacitor?.isNativePlatform?.()) return;
    if (window.Capacitor.getPlatform && window.Capacitor.getPlatform() !== "android") return;
    if (localStorage.getItem("hg_battery_tip_shown")) return;
    if (document.getElementById("hg-battery-tip-banner")) return;

    const banner = document.createElement("div");
    banner.id = "hg-battery-tip-banner";
    banner.style.cssText = "position:fixed; bottom:16px; left:1rem; right:1rem; max-width:440px; margin:0 auto; background:#0f172a; color:#fff; padding:0.9rem 1rem; border-radius:14px; box-shadow:0 10px 25px rgba(0,0,0,0.3); z-index:99998; display:flex; align-items:flex-start; gap:0.75rem; border:1px solid rgba(255,255,255,0.14);";
    banner.innerHTML = `
      <div style="font-size:1.25rem; line-height:1;">🔋</div>
      <div style="flex:1; font-size:0.76rem; line-height:1.4;">
        <div style="font-weight:800; font-size:0.84rem; margin-bottom:0.2rem;">Keep On-Time School Alerts Reliable</div>
        <div style="opacity:0.88;">On Xiaomi, Samsung, Vivo, Oppo &amp; Realme phones, set <strong>App Info → Battery → Unrestricted</strong> so 5 PM / 6 PM &amp; school alerts never get delayed.</div>
        <button id="hg-battery-tip-ok" style="margin-top:0.5rem; background:#4f46e5; color:#fff; border:none; padding:0.3rem 0.75rem; border-radius:7px; font-weight:700; font-size:0.72rem; cursor:pointer;">Got it</button>
      </div>
    `;
    document.body.appendChild(banner);
    document.getElementById("hg-battery-tip-ok")?.addEventListener("click", () => {
      localStorage.setItem("hg_battery_tip_shown", "1");
      banner.remove();
    });
  } catch (e) {}
}
