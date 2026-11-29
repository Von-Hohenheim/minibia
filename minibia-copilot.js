window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.createBot = function createBot() {
  const cleanups = [];
  const defaultAlarmAudioSrc = "https://upload.wikimedia.org/wikipedia/commons/transcoded/3/3f/ACA_Allertor_125_video.ogv/ACA_Allertor_125_video.ogv.480p.vp9.webm";
  const alarmAudioSrcStorageKey = "minibiaCopilot.audio.alarmSrc";
  const recentSentChats = [];
  const reconnectButtonSelectors = [
    "button",
    "[role=\"button\"]",
    "input[type=\"button\"]",
    "input[type=\"submit\"]",
    "a",
    ".button",
    ".btn",
  ];
  let alarmAudio = null;
  let reconnectObserver = null;
  let reconnectPollTimerId = null;
  let lastReconnectClickAt = 0;

  function addCleanup(fn) {
    if (typeof fn === "function") {
      cleanups.push(fn);
    }
  }

  function runCleanups() {
    while (cleanups.length) {
      const fn = cleanups.pop();
      try {
        fn();
      } catch (error) {
        console.error("[minibia-copilot] cleanup failed", error);
      }
    }
  }

  function getStoredAlarmAudioSrc() {
    try {
      const value = window.localStorage.getItem(alarmAudioSrcStorageKey);
      return value == null ? defaultAlarmAudioSrc : JSON.parse(value);
    } catch (error) {
      return defaultAlarmAudioSrc;
    }
  }

  function setStoredAlarmAudioSrc(src) {
    window.localStorage.setItem(alarmAudioSrcStorageKey, JSON.stringify(src));
    return src;
  }

  function destroyAlarmAudio() {
    if (!alarmAudio) {
      return;
    }

    try {
      alarmAudio.pause();
      alarmAudio.removeAttribute("src");
      alarmAudio.load();
    } catch (error) {
      console.error("[minibia-copilot] audio cleanup failed", error);
    }

    alarmAudio = null;
  }

  function getAlarmAudio() {
    const src = getStoredAlarmAudioSrc();
    if (!src) {
      return null;
    }

    if (!alarmAudio) {
      alarmAudio = new Audio(src);
      alarmAudio.preload = "auto";
    } else if (alarmAudio.src !== src) {
      alarmAudio.pause();
      alarmAudio = new Audio(src);
      alarmAudio.preload = "auto";
    }

    return alarmAudio;
  }

  function normalizeChatText(text) {
    return String(text || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function rememberSentChat(text) {
    const normalized = normalizeChatText(text);
    if (!normalized) {
      return;
    }

    recentSentChats.push({
      text: normalized,
      at: Date.now(),
    });

    const maxEntries = 20;
    if (recentSentChats.length > maxEntries) {
      recentSentChats.splice(0, recentSentChats.length - maxEntries);
    }
  }

  function isRecentSentChat(text, withinMs = 45000) {
    const normalized = normalizeChatText(text);
    if (!normalized) {
      return false;
    }

    const cutoff = Date.now() - withinMs;
    for (let index = recentSentChats.length - 1; index >= 0; index -= 1) {
      const entry = recentSentChats[index];
      if (entry.at < cutoff) {
        continue;
      }

      if (entry.text === normalized) {
        return true;
      }
    }

    return false;
  }

  function normalizeUiText(text) {
    return String(text || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function getSkillWindowValue(skillNames = []) {
    for (const skillName of skillNames) {
      const value =
        document.querySelector(`#skill-window div[skill="${skillName}"] .skill`)?.textContent?.trim() ||
        null;
      if (value) {
        return value;
      }
    }

    return null;
  }

  function parseNumberText(value) {
    if (value == null) {
      return null;
    }

    const normalized = String(value).replace(/[^\d.-]/g, "");
    if (!normalized) {
      return null;
    }

    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function isVisibleElement(element) {
    if (!(element instanceof Element)) {
      return false;
    }

    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }

    const style = window.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  function getElementUiText(element) {
    if (!(element instanceof Element)) {
      return "";
    }

    return normalizeUiText(
      element.textContent ||
      element.innerText ||
      element.getAttribute("value") ||
      element.getAttribute("aria-label") ||
      element.getAttribute("title") ||
      ""
    );
  }

  function findReconnectElement() {
    for (const selector of reconnectButtonSelectors) {
      const candidates = document.querySelectorAll(selector);
      for (const candidate of candidates) {
        if (!isVisibleElement(candidate)) {
          continue;
        }

        if (getElementUiText(candidate) === "reconnect") {
          return candidate;
        }
      }
    }

    return null;
  }

  function tryClickReconnect() {
    const now = Date.now();
    if (now - lastReconnectClickAt < 3000) {
      return false;
    }

    const reconnectElement = findReconnectElement();
    if (!reconnectElement) {
      return false;
    }

    reconnectElement.click();
    lastReconnectClickAt = now;
    console.log("[minibia-copilot] clicked reconnect");
    return true;
  }

  function startReconnectWatcher() {
    if (reconnectObserver || reconnectPollTimerId) {
      return;
    }

    const runCheck = () => {
      try {
        tryClickReconnect();
      } catch (error) {
        console.error("[minibia-copilot] reconnect watcher failed", error);
      }
    };

    reconnectObserver = new MutationObserver(runCheck);
    reconnectObserver.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden", "aria-hidden", "value"],
    });

    reconnectPollTimerId = window.setInterval(runCheck, 2000);
    runCheck();
  }

  function stopReconnectWatcher() {
    if (reconnectObserver) {
      reconnectObserver.disconnect();
      reconnectObserver = null;
    }

    if (reconnectPollTimerId) {
      window.clearInterval(reconnectPollTimerId);
      reconnectPollTimerId = null;
    }
  }

  startReconnectWatcher();

  const cancelMessageListeners = new Set();
  let cancelMessageHookInstalled = false;
  let cancelMessageInstallRetryId = null;
  let patchedNotificationProto = null;
  let originalNotificationCancel = null;
  let patchedInterfaceProto = null;
  let originalInterfaceCancel = null;

  function fireCancelMessage(text) {
    const value = typeof text === "string" ? text : String(text ?? "");
    cancelMessageListeners.forEach((cb) => {
      try { cb(value); } catch (error) {
        console.error("[minibia-copilot] cancel-message listener failed", error);
      }
    });
  }

  function tryInstallCancelMessageHook() {
    if (cancelMessageHookInstalled) return true;

    // Prefer the prototype patch because the server packet handler calls
    // NotificationManager.setCancelMessage directly, bypassing Interface.
    let notificationProto = null;
    try {
      if (typeof NotificationManager !== "undefined" && NotificationManager?.prototype?.setCancelMessage) {
        notificationProto = NotificationManager.prototype;
      }
    } catch (error) {}
    if (!notificationProto) {
      const live = window.gameClient?.interface?.notificationManager;
      if (live) notificationProto = Object.getPrototypeOf(live);
    }

    let interfaceProto = null;
    try {
      if (typeof Interface !== "undefined" && Interface?.prototype?.setCancelMessage) {
        interfaceProto = Interface.prototype;
      }
    } catch (error) {}
    if (!interfaceProto) {
      const live = window.gameClient?.interface;
      if (live) interfaceProto = Object.getPrototypeOf(live);
    }

    if (notificationProto?.setCancelMessage) {
      originalNotificationCancel = notificationProto.setCancelMessage;
      patchedNotificationProto = notificationProto;
      notificationProto.setCancelMessage = function patchedNotificationCancel(message) {
        fireCancelMessage(message);
        return originalNotificationCancel.apply(this, arguments);
      };
    }

    if (interfaceProto?.setCancelMessage) {
      originalInterfaceCancel = interfaceProto.setCancelMessage;
      patchedInterfaceProto = interfaceProto;
      interfaceProto.setCancelMessage = function patchedInterfaceCancel(message) {
        // Fire here too in case the NotificationManager prototype wasn't
        // available; downstream call will hit our notification patch
        // and de-dup is fine because listeners just react/throttle.
        if (!patchedNotificationProto) fireCancelMessage(message);
        return originalInterfaceCancel.apply(this, arguments);
      };
    }

    if (patchedNotificationProto || patchedInterfaceProto) {
      cancelMessageHookInstalled = true;
      console.log("[minibia-copilot] cancel-message hook installed", {
        notificationProto: !!patchedNotificationProto,
        interfaceProto: !!patchedInterfaceProto,
      });
      return true;
    }
    return false;
  }

  function installCancelMessageHook() {
    if (tryInstallCancelMessageHook()) return;
    if (cancelMessageInstallRetryId != null) return;
    cancelMessageInstallRetryId = window.setInterval(() => {
      if (tryInstallCancelMessageHook()) {
        window.clearInterval(cancelMessageInstallRetryId);
        cancelMessageInstallRetryId = null;
      }
    }, 1000);
  }

  function uninstallCancelMessageHook() {
    if (cancelMessageInstallRetryId != null) {
      window.clearInterval(cancelMessageInstallRetryId);
      cancelMessageInstallRetryId = null;
    }
    if (patchedNotificationProto && originalNotificationCancel) {
      if (patchedNotificationProto.setCancelMessage !== originalNotificationCancel) {
        patchedNotificationProto.setCancelMessage = originalNotificationCancel;
      }
    }
    if (patchedInterfaceProto && originalInterfaceCancel) {
      if (patchedInterfaceProto.setCancelMessage !== originalInterfaceCancel) {
        patchedInterfaceProto.setCancelMessage = originalInterfaceCancel;
      }
    }
    cancelMessageHookInstalled = false;
    patchedNotificationProto = null;
    originalNotificationCancel = null;
    patchedInterfaceProto = null;
    originalInterfaceCancel = null;
  }

  addCleanup(uninstallCancelMessageHook);

  return {
    version: "0.3.0",
    onCancelMessage(callback) {
      if (typeof callback !== "function") return () => {};
      cancelMessageListeners.add(callback);
      installCancelMessageHook();
      return () => cancelMessageListeners.delete(callback);
    },
    addCleanup,
    destroy() {
      if (this.panic?.stop) {
        this.panic.stop();
      }

      if (this.rune?.stop) {
        this.rune.stop({ persistEnabled: false });
      }

      if (this.heal?.stop) {
        this.heal.stop({ persistEnabled: false });
      }

      if (this.invisible?.stop) {
        this.invisible.stop({ persistEnabled: false });
      }

      if (this.attack?.stop) {
        this.attack.stop({ persistEnabled: false });
      }

      if (this.cave?.stop) {
        this.cave.stop({ persistEnabled: false });
      }

      if (this.equipRing?.stop) {
        this.equipRing.stop({ persistEnabled: false });
      }

      if (this.equipAmulet?.stop) {
        this.equipAmulet.stop({ persistEnabled: false });
      }

      if (this.lootbag?.stop) {
        this.lootbag.stop({ persistEnabled: false });
      }

      if (this.eat?.stop) {
        this.eat.stop({ persistEnabled: false });
      }

      if (this.talk?.stop) {
        this.talk.stop({ persistEnabled: false });
      }

      if (this.ui?.destroy) {
        this.ui.destroy();
      }

      stopReconnectWatcher();
      destroyAlarmAudio();
      runCleanups();
    },
    log(...args) {
      console.log("[minibia-copilot]", ...args);
    },
    storage: {
      get(key, fallback = null) {
        try {
          const value = window.localStorage.getItem(key);
          return value == null ? fallback : JSON.parse(value);
        } catch (error) {
          return fallback;
        }
      },
      set(key, value) {
        window.localStorage.setItem(key, JSON.stringify(value));
        return value;
      },
      remove(key) {
        window.localStorage.removeItem(key);
      },
    },
    getPlayerPosition() {
      return window.gameClient?.player?.getPosition?.() || null;
    },
    getPlayerState() {
      return window.gameClient?.player?.state || null;
    },
    getPlayerName() {
      return (
        String(
          this.getPlayerState()?.name ||
          window.gameClient?.player?.name ||
          window.gameClient?.player?.state?.name ||
          ""
        ).trim() || null
      );
    },
    getPlayerSnapshot() {
      const playerState = this.getPlayerState() || {};
      const levelText = getSkillWindowValue(["level"]);
      const magicLevelText = getSkillWindowValue(["magic", "magic-level", "mlvl"]);
      const experienceText = getSkillWindowValue(["experience", "exp"]);
      const capacityText = getSkillWindowValue(["capacity", "cap"]);

      return {
        name: this.getPlayerName(),
        level: parseNumberText(playerState.level) ?? parseNumberText(levelText),
        magicLevel: parseNumberText(playerState.magicLevel ?? playerState.magic_level) ?? parseNumberText(magicLevelText),
        health: parseNumberText(playerState.health),
        maxHealth: parseNumberText(playerState.maxHealth),
        mana: parseNumberText(playerState.mana),
        maxMana: parseNumberText(playerState.maxMana),
        experience: parseNumberText(playerState.experience ?? playerState.exp) ?? parseNumberText(experienceText),
        capacity: parseNumberText(playerState.capacity ?? playerState.cap) ?? parseNumberText(capacityText),
        food: getSkillWindowValue(["food"]),
      };
    },
    sendChat(text) {
      const channelManager = window.gameClient?.interface?.channelManager;
      if (!channelManager || !text) {
        return false;
      }

      channelManager.sendMessageText(text);
      rememberSentChat(text);
      this.log("sent chat:", text);
      return true;
    },
    isRecentSentChat(text, withinMs) {
      return isRecentSentChat(text, withinMs);
    },
    clickReconnect() {
      return tryClickReconnect();
    },
    clickHotbar(index) {
      const button = window.gameClient?.interface?.hotbarManager?.slots?.[index]?.canvas?.canvas;
      if (!button) {
        return false;
      }

      button.click();
      return true;
    },
    getAlarmAudioSrc() {
      return getStoredAlarmAudioSrc();
    },
    setAlarmAudioSrc(src) {
      const nextSrc = String(src || "").trim();
      if (!nextSrc) {
        return false;
      }

      setStoredAlarmAudioSrc(nextSrc);
      destroyAlarmAudio();
      this.log("alarm audio updated", nextSrc);
      return true;
    },
    unlockAudio() {
      try {
        const audio = getAlarmAudio();
        if (!audio) {
          return false;
        }

        audio.muted = true;
        const playResult = audio.play();

        if (playResult && typeof playResult.then === "function") {
          playResult
            .then(() => {
              audio.pause();
              audio.currentTime = 0;
              audio.muted = false;
            })
            .catch((error) => {
              audio.muted = false;
              this.log("audio unlock failed", error?.message || error);
            });
        } else {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        }

        return true;
      } catch (error) {
        console.error("[minibia-copilot] audio unlock failed", error);
        return false;
      }
    },
    playAlarm() {
      try {
        const audio = getAlarmAudio();
        if (!audio) {
          return false;
        }

        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
        const playResult = audio.play();

        if (playResult && typeof playResult.catch === "function") {
          playResult.catch((error) => {
            this.log("alarm playback failed", error?.message || error);
          });
        }

        return true;
      } catch (error) {
        console.error("[minibia-copilot] alarm failed", error);
        return false;
      }
    },
  };
};

window.__minibiaCopilotBundle =
  window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installRuntimeInspectorModule =
  function installRuntimeInspectorModule(bot) {
    const state = {
      installed: true,
      installedAt: new Date().toISOString(),
      client: null,
      lastRefresh: null,
    };

    const GLOBAL_CLIENT_NAMES = [
      "gameClient",
      "__minibiaGameClient",
      "minibiaGameClient",
    ];

    function log(...args) {
      console.log("[Minibia Runtime Inspector]", ...args);
    }

function safeGlobalRead(name) {
  try {
    let current = window;

    while (current) {
      const descriptor = Object.getOwnPropertyDescriptor(
        current,
        name
      );

      if (descriptor) {
        // Nunca ejecutar getters protegidos.
        if (!Object.prototype.hasOwnProperty.call(
          descriptor, "value"
        )) {
          return undefined;
        }

        return descriptor.value;
      }

      current = Object.getPrototypeOf(current);
    }
  } catch (error) {
    return undefined;
  }

  return undefined;
}

    function refresh() {
      let foundClient = null;
      let foundName = null;

      for (const name of GLOBAL_CLIENT_NAMES) {
        const candidate = safeGlobalRead(name);

        if (
          candidate !== null &&
          (typeof candidate === "object" ||
            typeof candidate === "function")
        ) {
          foundClient = candidate;
          foundName = name;
          break;
        }
      }

      state.client = foundClient;
      state.clientSource = foundName;
      state.lastRefresh = new Date().toISOString();

      return {
        found: Boolean(foundClient),
        source: foundName,
        type: foundClient ? typeof foundClient : null,
      };
    }

    function getClient() {
      if (!state.client) {
        refresh();
      }

      return state.client;
    }

    function getDescriptor(object, property) {
      let current = object;
      let depth = 0;

      while (current && depth < 10) {
        try {
          const descriptor = Object.getOwnPropertyDescriptor(
            current,
            property
          );

          if (descriptor) {
            return {
              descriptor,
              owner: current,
              inherited: depth > 0,
            };
          }

          current = Object.getPrototypeOf(current);
          depth++;
        } catch (error) {
          return {
            error: String(error),
          };
        }
      }

      return null;
    }

    function describe(value) {
      if (value === null) {
        return { type: "null", value: null };
      }

      const type = typeof value;

      if (
        type === "string" ||
        type === "number" ||
        type === "boolean" ||
        type === "undefined"
      ) {
        return {
          type,
          value,
        };
      }

      if (type === "function") {
        return {
          type: "function",
          name: value.name || "(anonymous)",
          length: value.length,
        };
      }

      let prototypeName = null;

      try {
        const prototype = Object.getPrototypeOf(value);
        const constructorDescriptor = prototype
          ? Object.getOwnPropertyDescriptor(
              prototype,
              "constructor"
            )
          : null;

        if (
          constructorDescriptor &&
          typeof constructorDescriptor.value === "function"
        ) {
          prototypeName =
            constructorDescriptor.value.name || null;
        }
      } catch (error) {
        // La descripción continúa sin el nombre del prototipo.
      }

      let keys = [];

      try {
        keys = Object.keys(value);
      } catch (error) {
        keys = [];
      }

      return {
        type: Array.isArray(value) ? "array" : "object",
        constructor: prototypeName,
        keyCount: keys.length,
        keys: keys.slice(0, 80),
      };
    }

    function getPathSegments(path) {
      if (Array.isArray(path)) {
        return path.map(String);
      }

      return String(path)
        .replace(/\[(\d+)\]/g, ".$1")
        .split(".")
        .filter(Boolean);
    }

    function inspect(path) {
      const client = getClient();

      if (!client) {
        return {
          found: false,
          error: "No se encontró una referencia global al GameClient.",
          availableGlobals: GLOBAL_CLIENT_NAMES.map((name) => ({
            name,
            available: safeGlobalRead(name) != null,
          })),
        };
      }

      const segments = getPathSegments(path);

      if (segments[0] === "client") {
        segments.shift();
      }

      let current = client;
      const traversed = [];

      for (const segment of segments) {
        if (
          current === null ||
          (typeof current !== "object" &&
            typeof current !== "function")
        ) {
          return {
            found: false,
            path,
            traversed,
            error: "El valor intermedio no es un objeto.",
          };
        }

        const result = getDescriptor(current, segment);

        if (!result || !result.descriptor) {
          return {
            found: false,
            path,
            traversed,
            missingProperty: segment,
          };
        }

        if (result.error) {
          return {
            found: false,
            path,
            traversed,
            error: result.error,
          };
        }

        const descriptor = result.descriptor;

        traversed.push({
          property: segment,
          inherited: result.inherited,
          kind: Object.prototype.hasOwnProperty.call(
            descriptor,
            "value"
          )
            ? "value"
            : "accessor",
        });

        // No ejecutamos getters ni métodos.
        if (!Object.prototype.hasOwnProperty.call(
          descriptor,
          "value"
        )) {
          return {
            found: true,
            path,
            traversed,
            accessor: true,
            getterAvailable: typeof descriptor.get === "function",
            setterAvailable: typeof descriptor.set === "function",
            note: "No se ejecutó el getter por seguridad.",
          };
        }

        current = descriptor.value;
      }

      return {
        found: true,
        path,
        traversed,
        result: describe(current),
        value: current,
      };
    }

    function snapshot() {
      const client = getClient();

      if (!client) {
        const result = {
          found: false,
          message:
            "No se encontró GameClient en las referencias globales conocidas.",
          globals: GLOBAL_CLIENT_NAMES.map((name) => ({
            name,
            available: safeGlobalRead(name) != null,
          })),
        };

        log("Snapshot:", result);
        return result;
      }

      const result = {
        found: true,
        source: state.clientSource,
        capturedAt: new Date().toISOString(),
        client: describe(client),
        properties: {},
      };

      let keys = [];

      try {
        keys = Object.getOwnPropertyNames(client);
      } catch (error) {
        result.error = String(error);
      }

      for (const key of keys.slice(0, 100)) {
        const descriptor = getDescriptor(client, key);

        if (!descriptor || !descriptor.descriptor) {
          result.properties[key] = {
            type: "unavailable",
          };
          continue;
        }

        const propertyDescriptor = descriptor.descriptor;

        if (
          !Object.prototype.hasOwnProperty.call(
            propertyDescriptor,
            "value"
          )
        ) {
          result.properties[key] = {
            type: "accessor",
            getter: typeof propertyDescriptor.get === "function",
            setter: typeof propertyDescriptor.set === "function",
            inherited: descriptor.inherited,
          };
          continue;
        }

        result.properties[key] = {
          ...describe(propertyDescriptor.value),
          inherited: descriptor.inherited,
        };
      }

      log("Snapshot del GameClient:", result);
      return result;
    }

    function find(term, options = {}) {
      const client = getClient();

      if (!client) {
        return {
          found: false,
          error: "GameClient no disponible.",
          matches: [],
        };
      }

      const searchTerm = String(term).toLowerCase();
      const maxDepth = Math.min(
        Number(options.maxDepth) || 3,
        5
      );
      const maxResults = Math.min(
        Number(options.maxResults) || 100,
        300
      );

      const matches = [];
      const visited = new WeakSet();

      function walk(object, path, depth) {
        if (
          !object ||
          (typeof object !== "object" &&
            typeof object !== "function") ||
          depth > maxDepth ||
          matches.length >= maxResults
        ) {
          return;
        }

        if (visited.has(object)) {
          return;
        }

        visited.add(object);

        let keys = [];

        try {
          keys = Object.getOwnPropertyNames(object);
        } catch (error) {
          return;
        }

        for (const key of keys) {
          if (matches.length >= maxResults) {
            return;
          }

          const currentPath = path
            ? `${path}.${key}`
            : key;

          if (key.toLowerCase().includes(searchTerm)) {
            matches.push({
              path: currentPath,
              property: key,
            });
          }

          const descriptor = Object.getOwnPropertyDescriptor(
            object,
            key
          );

          // No ejecutamos getters ni métodos.
          if (
            descriptor &&
            Object.prototype.hasOwnProperty.call(
              descriptor,
              "value"
            )
          ) {
            walk(
              descriptor.value,
              currentPath,
              depth + 1
            );
          }
        }
      }

      walk(client, "client", 0);

      log(`Búsqueda "${term}":`, matches);

      return {
        term,
        count: matches.length,
        matches,
        truncated: matches.length >= maxResults,
      };
    }

    function status() {
      return {
        installed: state.installed,
        installedAt: state.installedAt,
        clientAvailable: Boolean(getClient()),
        clientSource: state.clientSource || null,
        lastRefresh: state.lastRefresh,
        capabilities: [
          "snapshot",
          "inspect",
          "find",
          "refresh",
          "getClient",
          "status",
        ],
        restrictions: [
          "No ejecuta getters.",
          "No invoca métodos del juego.",
          "No modifica propiedades.",
          "No envía paquetes ni simula entradas.",
        ],
      };
    }

    const api = {
      snapshot,
      inspect,
      find,
      status,
      refresh,
      getClient,
    };

    refresh();

    bot.runtimeInspector = api;

    const previousInspector = window.__minibiaRuntimeInspector;

    window.__minibiaRuntimeInspector = api;

    if (typeof bot.addCleanup === "function") {
      bot.addCleanup(() => {
        state.installed = false;

        if (bot.runtimeInspector === api) {
          delete bot.runtimeInspector;
        }

        if (window.__minibiaRuntimeInspector === api) {
          if (previousInspector === undefined) {
            delete window.__minibiaRuntimeInspector;
          } else {
            window.__minibiaRuntimeInspector =
              previousInspector;
          }
        }
      });
    }

    log("Módulo instalado.", status());

    return api;
  };
// Minibia Runtime Adapter — lee exclusivamente datos visibles del DOM.
// La detección automática es conservadora: una sola barra de HP válida
// con nombre y maná visible. En caso ambiguo, devuelve null.
(function () {
  "use strict";

  window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};
  window.__minibiaCopilotBundle.installRuntimeAdapterModule =
    function installRuntimeAdapterModule(bot) {
      const nameStorageKey = "minibiaBot.runtimeAdapter.playerName";
      const modeStorageKey = "minibiaBot.runtimeAdapter.nameMode.v2";
      let mode = bot.storage?.get?.(modeStorageKey, "auto") === "manual"
        ? "manual" : "auto";
      let manualName = String(bot.storage?.get?.(nameStorageKey, "") || "").trim();
      if (mode === "manual" && !manualName) mode = "auto";

      const healthPattern = /^\s*(\d+)\s*\/\s*(\d+)\s*$/;

      function parsePercent(value) {
        const match = String(value || "").trim().match(/^(\d+(?:\.\d+)?)%$/);
        if (!match) return null;
        const num = Number(match[1]);
        return Number.isFinite(num) && num >= 0 && num <= 100 ? num : null;
      }

      function isVisible(element) {
        if (!element?.isConnected || element.getClientRects().length === 0) return false;
        const style = getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden";
      }

      function readCandidate(element) {
        if (!isVisible(element)) return null;
        const name = element.querySelector(".skull-name-row")?.textContent?.trim();
        const hp = element.querySelector(".value-health");
        const mana = element.querySelector(".value-mana");
        const match = hp?.getAttribute("title")?.match(healthPattern);
        const manaPercent = parsePercent(mana?.style?.width);
        if (!name || !match || manaPercent === null) return null;
        const health = Number(match[1]);
        const maxHealth = Number(match[2]);
        if (!Number.isSafeInteger(health) || !Number.isSafeInteger(maxHealth) ||
            maxHealth <= 0 || health < 0 || health > maxHealth) return null;
        return {
          name,
          health,
          maxHealth,
          healthPercent: Math.round((health / maxHealth) * 10000) / 100,
          mana: null,
          maxMana: null,
          manaPercent,
          source: "dom",
          observedAt: new Date().toISOString(),
        };
      }

      function candidates() {
        return Array.from(document.querySelectorAll(".text-window"))
          .map(readCandidate).filter(Boolean);
      }

      function getStats() {
        const all = candidates();
        const matches = mode === "manual"
          ? all.filter((item) => item.name === manualName)
          : all;
        // No inferir al jugador por proximidad ni escoger el primer nombre.
        return matches.length === 1 ? matches[0] : null;
      }

      function setPlayerName(name) {
        if (typeof name !== "string") return false;
        const cleaned = name.trim();
        if (!cleaned || cleaned.toLowerCase() === "auto") {
          mode = "auto";
          manualName = "";
        } else {
          mode = "manual";
          manualName = cleaned;
        }
        bot.storage?.set?.(modeStorageKey, mode);
        if (manualName) bot.storage?.set?.(nameStorageKey, manualName);
        return true;
      }

      const api = {
        getStats,
        setPlayerName,
        status() {
          const all = candidates();
          const matching = mode === "manual"
            ? all.filter((item) => item.name === manualName)
            : all;
          const stats = matching.length === 1 ? matching[0] : null;
          return {
            installed: true,
            detectionMode: mode,
            playerName: stats?.name ?? (mode === "manual" ? manualName : null),
            playerVisible: !!stats,
            healthAvailable: stats?.health != null,
            manaPercentAvailable: stats?.manaPercent != null,
            candidateCount: matching.length,
            reason: matching.length === 0 ? "Sin candidato válido" :
              matching.length > 1 ? "Varios candidatos: lectura bloqueada" : null,
            source: "dom",
            readOnly: true,
          };
        },
      };

      bot.runtimeAdapter = api;
      window.__minibiaRuntimeAdapter = api;
      bot.addCleanup?.(() => {
        if (window.__minibiaRuntimeAdapter === api) delete window.__minibiaRuntimeAdapter;
        if (bot.runtimeAdapter === api) delete bot.runtimeAdapter;
      });
      return api;
    };
})();
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installPzModule = function installPzModule(bot) {
  const homeStorageKey = "minibiaCopilot.pz.home";

  function getLoadedTiles() {
    const chunks = window.gameClient?.world?.chunks || [];
    const tiles = [];

    for (const chunk of chunks) {
      if (!chunk?.tiles) continue;

      for (const tile of chunk.tiles) {
        if (tile?.__position) {
          tiles.push(tile);
        }
      }
    }

    return tiles;
  }

  function hasPzFlag(tile) {
    return !!tile && ((tile.flags || 0) & 1) !== 0;
  }

  function getPzCandidates() {
    const me = bot.getPlayerPosition();
    if (!me) return [];

    return getLoadedTiles()
      .filter((tile) => hasPzFlag(tile) && tile.__position?.z === me.z)
      .map((tile) => {
        const p = tile.__position;
        return {
          tile,
          x: p.x,
          y: p.y,
          z: p.z,
          flags: tile.flags || 0,
          dist: Math.abs(p.x - me.x) + Math.abs(p.y - me.y),
        };
      })
      .sort((a, b) => a.dist - b.dist);
  }

  function goToTile(tile) {
    if (!tile?.__position) return false;

    const from = bot.getPlayerPosition();
    if (!from) return false;

    const p = tile.__position;
    const to = new Position(p.x, p.y, p.z);

    try {
      window.gameClient?.world?.pathfinder?.findPath?.(from, to);
      bot.log("pathing to", { x: p.x, y: p.y, z: p.z, flags: tile.flags });
      return true;
    } catch (error) {
      bot.log("pathing failed", { x: p.x, y: p.y, z: p.z, error: error?.message });
      return false;
    }
  }

  function goToNearestPz(maxAttempts = 20) {
    const candidates = getPzCandidates().slice(0, maxAttempts);

    if (!candidates.length) {
      bot.log("No PZ candidates found");
      return false;
    }

    for (const candidate of candidates) {
      if (goToTile(candidate.tile)) {
        bot.log("selected PZ", {
          x: candidate.x,
          y: candidate.y,
          z: candidate.z,
          flags: candidate.flags,
          dist: candidate.dist,
        });
        return true;
      }
    }

    bot.log("No PZ candidate accepted by pathfinder");
    return false;
  }

  function setHomePz(x, y, z) {
    const home = { x, y, z };
    bot.storage.set(homeStorageKey, home);
    bot.log("home PZ set", home);
    return home;
  }

  function setHomePzCurrentSpot() {
    const pos = bot.getPlayerPosition();
    if (!pos) {
      bot.log("Could not read current position");
      return null;
    }

    return setHomePz(pos.x, pos.y, pos.z);
  }

  function getHomePz() {
    return bot.storage.get(homeStorageKey, null);
  }

  function clearHomePz() {
    bot.storage.remove(homeStorageKey);
    bot.log("home PZ cleared");
  }

  function getNearestPzTo(x, y, z) {
    const candidates = getLoadedTiles()
      .filter((tile) => hasPzFlag(tile) && tile.__position?.z === z)
      .map((tile) => {
        const p = tile.__position;
        return {
          tile,
          x: p.x,
          y: p.y,
          z: p.z,
          flags: tile.flags || 0,
          dist: Math.abs(p.x - x) + Math.abs(p.y - y),
        };
      })
      .sort((a, b) => a.dist - b.dist);

    return candidates[0] || null;
  }

  function goToHomePz() {
    const home = getHomePz();
    if (!home) {
      bot.log("No home PZ set");
      return false;
    }

    const candidate = getNearestPzTo(home.x, home.y, home.z);
    if (!candidate) {
      bot.log("No loaded PZ found near saved home", home);
      return false;
    }

    bot.log("home candidate", {
      x: candidate.x,
      y: candidate.y,
      z: candidate.z,
      flags: candidate.flags,
      distFromHome: candidate.dist,
    });

    return goToTile(candidate.tile);
  }

  function printPzCandidates(limit = 10) {
    const rows = getPzCandidates()
      .slice(0, limit)
      .map((candidate) => ({
        x: candidate.x,
        y: candidate.y,
        z: candidate.z,
        flags: candidate.flags,
        dist: candidate.dist,
      }));

    console.table(rows);
    return rows;
  }

  bot.pz = {
    getLoadedTiles,
    getPzCandidates,
    goToTile,
    goToNearestPz,
    setHomePz,
    setHomePzCurrentSpot,
    getHomePz,
    clearHomePz,
    getNearestPzTo,
    goToHomePz,
    printPzCandidates,
  };

  bot.goToNearestPz = goToNearestPz;
  bot.setHomePz = setHomePz;
  bot.setHomePzCurrentSpot = setHomePzCurrentSpot;
  bot.getHomePz = getHomePz;
  bot.clearHomePz = clearHomePz;
  bot.goToHomePz = goToHomePz;
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installXrayModule = function installXrayModule(bot) {
  "use strict";

  const configStorageKey = "minibiaCopilot.xray.config";
  const overlayRootId = "minibia-copilot-xray-overlay";
  const overlayStyleId = "minibia-copilot-xray-overlay-style";
  const radarRootId = "minibia-copilot-xray-radar";
  const radarStyleId = "minibia-copilot-xray-radar-style";
  const radarRefreshMs = 800;
  const refreshMs = 350;
  const state = {
    running: false, timerId: null, lastError: null, provider: null,
    battleDomSignature: null,
    battleHiddenSinceAt: null,
    battleLastChangedWhileHiddenAt: null,
    battleHiddenChangesObserved: 0,
    battleWasVisible: null,
    radarRunning: false,
    radarTimerId: null,
    radarSeenIds: new Set(),
    radarBaselineDone: false,
    radarAlertsAt: new Map(),
    radarLastAlert: null,
    radarLastRenderAt: null,
    radarDragCleanup: null,
    radarToastTimerId: null,
  };
  const config = Object.assign({
    overlayEnabled: false,
    selectedFloor: null,
    radarEnabled: false,
    playerAlertsEnabled: false,
    radarPosition: null,
  }, bot.storage?.get?.(configStorageKey, {}) || {});

  function floorValue(value) {
    if (value == null || value === "" || value === "all") return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n <= 15 ? n : null;
  }

  config.selectedFloor = floorValue(config.selectedFloor);
  config.radarEnabled = config.radarEnabled === true;
  config.playerAlertsEnabled = config.playerAlertsEnabled === true;
  if (!config.radarPosition ||
      !Number.isFinite(config.radarPosition.left) ||
      !Number.isFinite(config.radarPosition.top)) {
    config.radarPosition = null;
  }
  function save() { bot.storage?.set?.(configStorageKey, { ...config }); }
  function normalizedName(value) { return String(value || "").trim().toLowerCase(); }

  function positionOf(value) {
    if (!value || typeof value !== "object") return null;
    const x = Number(value.x), y = Number(value.y), z = Number(value.z);
    if (![x, y, z].every(Number.isSafeInteger) || z < 0 || z > 15) return null;
    return { x, y, z };
  }

  // Nunca ejecutar el getter protegido de window.gameClient.
  // En clientes anteriores era una propiedad de datos ordinaria.
  function legacyClient() {
    const descriptor = Object.getOwnPropertyDescriptor(window, "gameClient");
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value")) return null;
    return descriptor.value && typeof descriptor.value === "object" ? descriptor.value : null;
  }

  function readDomSnapshot() {
    // Solo tomar coordenadas explícitas publicadas como atributos del DOM.
    // No extrapolar coordenadas a partir de nombres de una battle list.
    const playerElement = document.querySelector(
      '[data-player-position][data-x][data-y][data-z], [data-player="self"][data-x][data-y][data-z]'
    );
    const playerPosition = playerElement ? positionOf({
      x: playerElement.dataset.x,
      y: playerElement.dataset.y,
      z: playerElement.dataset.z,
    }) : null;
    const creatureElements = Array.from(document.querySelectorAll(
      '[data-creature-id][data-x][data-y][data-z]'
    )).slice(0, 300);
    const creatures = creatureElements.map((el) => ({
      id: el.dataset.creatureId,
      name: el.dataset.creatureName || el.getAttribute("aria-label") || "",
      type: /^player$/i.test(el.dataset.creatureType || "") ? 0 : 1,
      __position: positionOf({ x: el.dataset.x, y: el.dataset.y, z: el.dataset.z }),
    })).filter(c => c.__position);
    return { playerPosition, creatures };
  }


  // Fuente de compatibilidad: solo entradas ya visibles en la interfaz Battle List.
  // NO ofrece coordenadas, pisos ni criaturas no mostradas por el juego.
  // Se mantiene independiente de getVisibleCreatures() para no alterar Panic/Attack.
  function getBattleListSnapshot() {
    const windowEl = document.querySelector("#battle-window");
    const windowFound = !!(windowEl && windowEl.isConnected);
    const windowVisible = !!(windowFound &&
      windowEl.getClientRects().length &&
      window.getComputedStyle(windowEl).visibility !== "hidden" &&
      window.getComputedStyle(windowEl).display !== "none");

    // Aunque Battle esté con display:none, sus filas siguen en el DOM.
    // No filtrar por getClientRects() de cada fila: los elementos ocultos
    // tampoco tienen rectángulos, pero sus textos pueden seguir disponibles.
    const rows = windowFound
      ? Array.from(windowEl.querySelectorAll('.battle-window-target-wrapper[id]')).slice(0, 200)
      : [];
    const seen = new Set();
    const entries = [];
    for (const row of rows) {
      const id = String(row.id || "").trim();
      if (!/^\d+$/.test(id) || seen.has(id) || !row.isConnected) continue;
      const name = row.querySelector('.battle-window-target-title')?.textContent?.trim() || "";
      if (!name || name === "???") continue;
      seen.add(id);
      const detail = row.querySelector('.battle-window-target-sub')?.textContent?.trim() || "";
      const rawHealth = row.querySelector('.battle-window-bar-wrapper .bar-text')?.textContent?.trim() || "";
      const match = rawHealth.match(/^(\d+)\s*\/\s*(\d+)$/);
      entries.push({
        id, name, detail,
        health: match ? Number(match[1]) : null,
        maxHealth: match ? Number(match[2]) : null,
        healthText: rawHealth && rawHealth !== "???" ? rawHealth : null,
        active: row.style?.display === 'flex',
        selected: row.style?.display === 'flex' && /^(red|rgb\(255,\s*0,\s*0\))$/i.test(row.style?.borderColor || ''),
        healthPercent: match && Number(match[2]) > 0 && Number(match[1]) <= Number(match[2])
          ? Number(match[1]) / Number(match[2]) * 100 : null,
        position: null,
        type: null,
        source: 'battle-list-dom',
      });
    }

    // Cambios en filas o HP con Battle cerrada sirven como evidencia
    // de actualización. Que no haya cambios NO prueba que estén obsoletas.
    const signature = JSON.stringify(entries.map(e => [e.id,e.name,e.detail,e.healthText,e.active,e.selected]));
    if (windowVisible) {
      state.battleHiddenSinceAt = null;
      state.battleLastChangedWhileHiddenAt = null;
      state.battleHiddenChangesObserved = 0;
    } else if (windowFound) {
      if (state.battleWasVisible !== false || state.battleHiddenSinceAt == null) {
        state.battleHiddenSinceAt = Date.now();
        state.battleLastChangedWhileHiddenAt = null;
        state.battleHiddenChangesObserved = 0;
      } else if (state.battleDomSignature !== null && state.battleDomSignature !== signature) {
        state.battleLastChangedWhileHiddenAt = Date.now();
        state.battleHiddenChangesObserved += 1;
      }
    } else {
      state.battleHiddenSinceAt = null;
      state.battleLastChangedWhileHiddenAt = null;
      state.battleHiddenChangesObserved = 0;
    }
    state.battleDomSignature = signature;
    state.battleWasVisible = windowVisible;
    return {
      windowFound,
      windowVisible,
      entries,
      entriesInDom: entries.length,
      hiddenSinceAt: state.battleHiddenSinceAt,
      lastChangedWhileHiddenAt: state.battleLastChangedWhileHiddenAt,
      hiddenChangesObserved: state.battleHiddenChangesObserved,
      updatesWhileHiddenConfirmed: !windowVisible && state.battleHiddenChangesObserved > 0,
    };
  }

  function getBattleListCreatures() {
    return getBattleListSnapshot().entries;
  }

  function getActiveBattleTargets() {
    return getBattleListCreatures().filter(entry => entry.active);
  }

  function getSelectedBattleTarget() {
    const selected = getActiveBattleTargets().filter(entry => entry.selected);
    return selected.length === 1 ? selected[0] : null;
  }

  function inspectBattleList() {
    const snapshot = getBattleListSnapshot();
    return {
      ...snapshot,
      count: snapshot.entries.length,
      hasCoordinates: false,
      note: !snapshot.windowVisible && snapshot.entries.length
        ? (snapshot.updatesWhileHiddenConfirmed
          ? 'Hay cambios en el DOM de Battle List con la ventana cerrada. No ofrece coordenadas ni otros pisos.'
          : 'Las filas siguen en el DOM con Battle cerrada, pero no se ha comprobado que sigan actualizándose.')
        : 'Solo lee entradas de Battle List; no informa posiciones ni otros pisos.', 
    };
  }

  function normalizeCreatures(input) {
    let values = [];
    if (Array.isArray(input)) values = input;
    else if (input && typeof input === "object") values = Object.values(input);
    return values.slice(0, 1000).filter(Boolean).map((creature) => {
      const position = positionOf(creature.__position || creature.position);
      if (!position) return null;
      return {
        ...creature,
        id: creature.id ?? null,
        name: String(creature.name || ""),
        type: creature.type === 0 || creature.type === "player" ? 0 : 1,
        __position: position,
      };
    }).filter(Boolean);
  }

  function readSnapshot() {
    state.lastError = null;
    const dom = readDomSnapshot();
    let source = "unavailable";
    let snapshot = null;

    try {
      if (state.provider) {
        snapshot = state.provider();
        source = "custom-provider";
      } else if (typeof bot.runtimeAdapter?.getWorldSnapshot === "function") {
        snapshot = bot.runtimeAdapter.getWorldSnapshot();
        source = "runtime-adapter";
      } else {
        const client = legacyClient();
        if (client?.world?.activeCreatures) {
          snapshot = {
            playerPosition: client.player?.__position || client.player?.position,
            playerId: client.player?.id,
            creatures: client.world.activeCreatures,
          };
          source = "legacy-data-property";
        } else if (dom.playerPosition && dom.creatures.length) {
          snapshot = dom;
          source = "dom-positions";
        }
      }
    } catch (error) {
      state.lastError = String(error?.message || error);
      source = "error";
    }

    if (!snapshot || typeof snapshot !== "object") {
      return { source, playerPosition: dom.playerPosition, creatures: [], available: false };
    }

    const playerPosition = positionOf(
      snapshot.playerPosition || snapshot.player?.__position || snapshot.player?.position
    ) || dom.playerPosition;
    const playerId = snapshot.playerId ?? snapshot.player?.id ?? null;
    const playerName = normalizedName(
      snapshot.playerName || snapshot.player?.name || bot.runtimeAdapter?.getStats?.()?.name
    );
    const creatures = normalizeCreatures(snapshot.creatures || snapshot.activeCreatures || []);
    const filtered = creatures.filter((creature) => {
      if (playerId != null && creature.id === playerId) return false;
      if (playerName && normalizedName(creature.name) === playerName) return false;
      return true;
    });
    return {
      source,
      playerPosition,
      creatures: filtered,
      available: !!playerPosition && source !== "error",
    };
  }

  function near(me, pos) {
    return !!(me && pos && Math.abs(pos.x - me.x) <= 8 && Math.abs(pos.y - me.y) <= 6);
  }

  function getVisibleCreatures() {
    const data = readSnapshot();
    if (!data.playerPosition) return [];
    return data.creatures.filter(c => near(data.playerPosition, c.__position));
  }
  function getVisiblePlayers({ sameFloorOnly = false } = {}) {
    const data = readSnapshot();
    if (!data.playerPosition) return [];
    return data.creatures.filter(c =>
      c.type === 0 && near(data.playerPosition, c.__position) &&
      (!sameFloorOnly || c.__position.z === data.playerPosition.z)
    );
  }
  function getVisibleMonsters({ sameFloorOnly = false } = {}) {
    const data = readSnapshot();
    if (!data.playerPosition) return [];
    return data.creatures.filter(c =>
      c.type !== 0 && near(data.playerPosition, c.__position) &&
      (!sameFloorOnly || c.__position.z === data.playerPosition.z)
    );
  }

  function overlayCreaturesFrom(data) {
    const me = data.playerPosition;
    if (!me) return [];
    return data.creatures.filter(c => {
      const pos = c.__position;
      if (!pos) return false;
      if (config.selectedFloor != null && pos.z !== config.selectedFloor) return false;
      return pos.z !== me.z ? near(me, pos) : !near(me, pos);
    });
  }
  function getOverlayCreatures() { return overlayCreaturesFrom(readSnapshot()); }

  function getViewportRect() {
    const canvases = Array.from(document.querySelectorAll("canvas"))
      .map(canvas => canvas.getBoundingClientRect())
      .filter(rect => rect.width >= 200 && rect.height >= 150)
      .sort((a, b) => b.width * b.height - a.width * a.height);
    return canvases[0] || null;
  }

  function ensureOverlay() {
    let style = document.getElementById(overlayStyleId);
    if (!style) {
      style = document.createElement("style");
      style.id = overlayStyleId;
      style.textContent = `
        #${overlayRootId}{position:fixed;inset:0;pointer-events:none;z-index:999998}
        #${overlayRootId} .mc-xray-marker{
          position:fixed;transform:translate(-50%,-50%);padding:2px 6px;
          border:1px solid rgba(255,211,128,.85);border-radius:999px;
          background:rgba(65,24,12,.78);color:#ffe7ae;
          font:11px/1.2 Verdana,sans-serif;white-space:nowrap}
        #${overlayRootId} .mc-xray-marker-offscreen{
          border-color:rgba(123,235,178,.92);background:rgba(11,61,43,.8);color:#d8ffea}`;
      document.head.appendChild(style);
    }
    let root = document.getElementById(overlayRootId);
    if (!root) {
      root = document.createElement("div");
      root.id = overlayRootId;
      document.body.appendChild(root);
    }
    return root;
  }

  function clearOverlay() {
    document.getElementById(overlayRootId)?.remove();
    document.getElementById(overlayStyleId)?.remove();
  }

  function healthText(creature) {
    const rawHp = creature.health ?? creature.hp;
    const rawMaxHp = creature.maxHealth ?? creature.maxHp;
    const h = rawHp == null ? null : Number(rawHp);
    const max = rawMaxHp == null ? null : Number(rawMaxHp);
    if (h !== null && max !== null && Number.isFinite(h) && Number.isFinite(max) && max > 0) return ` ${h}/${max} HP`;
    const rawPercent = creature.healthPercent ?? creature.hpPercent;
    const percent = rawPercent == null ? null : Number(rawPercent);
    return percent !== null && Number.isFinite(percent) && percent >= 0 && percent <= 100
      ? ` ${Math.round(percent)}% HP` : "";
  }
  function clamp(value, min, max) { return Math.max(min, Math.min(value, max)); }

  function renderOverlay() {
    if (!state.running) return;
    const root = ensureOverlay();
    const data = readSnapshot();
    const rect = getViewportRect();
    const creatures = overlayCreaturesFrom(data);
    root.replaceChildren();
    if (!data.playerPosition || !rect || !creatures.length) return;
    const me = data.playerPosition;
    const tileW = rect.width / 17, tileH = rect.height / 13;
    const margin = 42;
    for (const creature of creatures) {
      const pos = creature.__position;
      const sameFloor = pos.z === me.z;
      const floorOffset = me.z - pos.z;
      const node = document.createElement("div");
      node.className = sameFloor ? "mc-xray-marker mc-xray-marker-offscreen" : "mc-xray-marker";
      const floorText = floorOffset === 0 ? "" : ` (${floorOffset > 0 ? "+" : ""}${floorOffset})`;
      node.textContent = (creature.name || (creature.type === 0 ? "Player" : "Mob")) + floorText + healthText(creature);
      const x = rect.left + (pos.x - me.x + 8.5) * tileW;
      const y = rect.top + (pos.y - me.y + 6.5) * tileH;
      node.style.left = `${clamp(x, rect.left + margin, rect.right - margin)}px`;
      node.style.top = `${clamp(y, rect.top + margin, rect.bottom - margin)}px`;
      root.appendChild(node);
    }
  }


// Radar independiente, basado SOLO en las filas existentes en Battle List.
// Battle puede estar con display:none; no se deducen criaturas ocultas ni coordenadas.
function isIdentifiedPlayer(entry) {
  return /\bLVL\s+\d+\s*\[(?:EK|ED|MS|RP|KNIGHT|DRUID|PALADIN|SORCERER)\]/i
    .test(String(entry.detail || ""));
}

function getRadarEntries() {
  return getBattleListSnapshot().entries.map(entry => ({
    ...entry,
    kind: isIdentifiedPlayer(entry) ? "player" : "unknown",
  }));
}

function clampRadarPosition(left, top, root) {
  const rect = root?.getBoundingClientRect?.();
  const width = rect?.width || 280;
  const height = rect?.height || 190;
  return {
    left: Math.max(0, Math.min(Math.round(left), Math.max(0, (window.innerWidth || 900) - width))),
    top: Math.max(0, Math.min(Math.round(top), Math.max(0, (window.innerHeight || 600) - Math.min(height, 90)))),
  };
}

function setRadarPosition(left, top, persist = true) {
  const root = document.getElementById(radarRootId);
  const next = clampRadarPosition(Number(left) || 0, Number(top) || 0, root);
  if (root) {
    root.style.left = `${next.left}px`;
    root.style.top = `${next.top}px`;
  }
  if (persist) {
    config.radarPosition = next;
    save();
  }
  return next;
}

function ensureRadar() {
  if (!document.getElementById(radarStyleId)) {
    const style = document.createElement("style");
    style.id = radarStyleId;
    style.textContent = `
      #${radarRootId}{position:fixed;left:18px;top:110px;width:280px;max-width:calc(100vw - 12px);
        z-index:1000001;background:rgba(12,19,31,.96);color:#e7edf5;border:1px solid #3c5266;
        border-radius:12px;box-shadow:0 12px 38px rgba(0,0,0,.55);font:12px/1.4 Verdana,sans-serif;
        overflow:hidden;pointer-events:auto;box-sizing:border-box}
      #${radarRootId} .mc-xray-radar-head{display:flex;align-items:center;gap:8px;padding:11px 12px;
        background:linear-gradient(120deg,#1e3449,#112333);cursor:move;user-select:none;touch-action:none}
      #${radarRootId} .mc-xray-radar-title{font-weight:700;letter-spacing:.5px;flex:1}
      #${radarRootId} .mc-xray-radar-count{color:#c1d8e8;font-weight:700}
      #${radarRootId} .mc-xray-radar-close{background:none;color:#d5e2ef;border:1px solid #526b81;
        border-radius:6px;cursor:pointer;font-size:16px;line-height:1;padding:2px 7px}
      #${radarRootId} .mc-xray-radar-sub{padding:7px 12px;color:#a8bed0;border-bottom:1px solid #314556;
        font-size:10px;min-height:15px}
      #${radarRootId} .mc-xray-radar-items{overflow-y:auto;max-height:min(360px,45vh);scrollbar-width:thin}
      #${radarRootId} .mc-xray-radar-row{padding:8px 11px;border-bottom:1px solid rgba(110,139,163,.2)}
      #${radarRootId} .mc-xray-radar-line{display:flex;align-items:center;gap:7px;min-width:0}
      #${radarRootId} .mc-xray-radar-dot{width:7px;height:7px;border-radius:50%;background:#6c8899;flex:none}
      #${radarRootId} .mc-xray-radar-row[data-kind="player"] .mc-xray-radar-dot{background:#f2ba68}
      #${radarRootId} .mc-xray-radar-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
        flex:1;font-weight:600}
      #${radarRootId} .mc-xray-radar-hp{color:#c9dded;font-size:10px;white-space:nowrap}
      #${radarRootId} .mc-xray-radar-meta{color:#8babc0;font-size:10px;padding-left:14px;margin-top:3px}
      #${radarRootId} .mc-xray-radar-track{height:3px;border-radius:5px;background:#2c3d4b;
        overflow:hidden;margin:5px 0 0 14px}
      #${radarRootId} .mc-xray-radar-fill{height:100%;background:#70d4a1}
      #${radarRootId} .mc-xray-radar-empty{padding:14px 12px;color:#b2c5d3}
      #${radarRootId} .mc-xray-radar-footer{color:#809aad;font-size:10px;padding:7px 12px}
      #${radarRootId} .mc-xray-radar-alert{padding:8px 12px;background:#493225;color:#ffe1b1;
        border-top:1px solid #a7763a;font-weight:600}
    `;
    document.head.appendChild(style);
  }

  let root = document.getElementById(radarRootId);
  if (root) return root;

  root = document.createElement("section");
  root.id = radarRootId;
  root.setAttribute("aria-label", "Radar de Battle List");
  const header = document.createElement("div");
  header.className = "mc-xray-radar-head";
  const title = document.createElement("span");
  title.className = "mc-xray-radar-title";
  title.textContent = "RADAR · BATTLE";
  const count = document.createElement("span");
  count.className = "mc-xray-radar-count";
  count.textContent = "0";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "mc-xray-radar-close";
  close.title = "Ocultar radar";
  close.setAttribute("aria-label", "Ocultar radar");
  close.textContent = "×";
  close.addEventListener("click", () => setRadarEnabled(false));
  header.append(title, count, close);

  const sub = document.createElement("div");
  sub.className = "mc-xray-radar-sub";
  const items = document.createElement("div");
  items.className = "mc-xray-radar-items";
  const footer = document.createElement("div");
  footer.className = "mc-xray-radar-footer";
  footer.textContent = "Solo Battle List · sin coordenadas ni pisos";
  const alert = document.createElement("div");
  alert.className = "mc-xray-radar-alert";
  alert.hidden = true;
  root.append(header, sub, items, footer, alert);
  document.body.appendChild(root);

  const saved = config.radarPosition;
  setRadarPosition(saved?.left ?? 18, saved?.top ?? 110, false);

  // Arrastrar la cabecera con mouse o pantalla tactil; no robar clicks al botón cerrar.
  header.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.target === close || close.contains(event.target)) return;
    if (state.radarDragCleanup) state.radarDragCleanup();
    const startX = event.clientX, startY = event.clientY;
    const rect = root.getBoundingClientRect();
    const originalX = rect.left, originalY = rect.top;
    function move(e) {
      setRadarPosition(originalX + e.clientX - startX, originalY + e.clientY - startY, false);
    }
    function finish(e) {
      move(e);
      state.radarDragCleanup?.();
      config.radarPosition = clampRadarPosition(
        parseFloat(root.style.left) || 0, parseFloat(root.style.top) || 0, root
      );
      save();
    }
    function cleanup() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      state.radarDragCleanup = null;
    }
    function cancel() { cleanup(); }
    state.radarDragCleanup = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    event.preventDefault();
  });
  return root;
}

function showRadarPlayerAlert(entry, root) {
  const alert = root.querySelector(".mc-xray-radar-alert");
  if (!alert) return;
  alert.textContent = `Jugador detectado: ${entry.name}`;
  alert.hidden = false;
  state.radarLastAlert = { id: entry.id, name: entry.name, at: Date.now() };
  if (state.radarToastTimerId != null) window.clearTimeout(state.radarToastTimerId);
  state.radarToastTimerId = window.setTimeout(() => {
    alert.hidden = true;
    state.radarToastTimerId = null;
  }, 7000);
}

function watchNewPlayers(entries, root) {
  const now = Date.now();
  const present = new Set(entries.map(e => e.id));
  if (state.radarBaselineDone && config.playerAlertsEnabled) {
    for (const entry of entries) {
      if (state.radarSeenIds.has(entry.id) || !isIdentifiedPlayer(entry)) continue;
      const last = state.radarAlertsAt.get(entry.id) || 0;
      if (now - last < 60000) continue;
      state.radarAlertsAt.set(entry.id, now);
      showRadarPlayerAlert(entry, root);
    }
  }
  state.radarSeenIds = present;
  state.radarBaselineDone = true;
  if (state.radarAlertsAt.size > 200) {
    for (const [id, at] of state.radarAlertsAt) {
      if (now - at > 120000) state.radarAlertsAt.delete(id);
    }
  }
}

function renderRadar() {
  if (!state.radarRunning) return;
  const root = ensureRadar();
  const snapshot = getBattleListSnapshot();
  const entries = snapshot.entries;
  const count = root.querySelector(".mc-xray-radar-count");
  const sub = root.querySelector(".mc-xray-radar-sub");
  const items = root.querySelector(".mc-xray-radar-items");
  if (!count || !sub || !items) return;
  const playerCount = entries.filter(isIdentifiedPlayer).length;
  count.textContent = `${entries.length}`;
  sub.textContent = !snapshot.windowFound ? "Battle List no encontrada" :
    snapshot.windowVisible ? `Battle abierta · ${playerCount} jugadores identificados` :
    snapshot.updatesWhileHiddenConfirmed
      ? `Battle cerrada · cambios confirmados · ${playerCount} jugadores`
      : `Battle cerrada · filas en DOM, actualización sin confirmar`;

  const previousScroll = items.scrollTop;
  const ordered = entries.slice().sort((a, b) =>
    Number(isIdentifiedPlayer(b)) - Number(isIdentifiedPlayer(a))
  );
  const fragments = document.createDocumentFragment();
  if (!ordered.length) {
    const empty = document.createElement("div");
    empty.className = "mc-xray-radar-empty";
    empty.textContent = snapshot.windowFound ? "No hay criaturas en Battle List" : "Abre Battle List para verificar datos";
    fragments.appendChild(empty);
  } else {
    for (const entry of ordered.slice(0, 60)) {
      const row = document.createElement("div");
      row.className = "mc-xray-radar-row";
      row.dataset.kind = isIdentifiedPlayer(entry) ? "player" : "unknown";
      const line = document.createElement("div");
      line.className = "mc-xray-radar-line";
      const dot = document.createElement("span");
      dot.className = "mc-xray-radar-dot";
      const name = document.createElement("span");
      name.className = "mc-xray-radar-name";
      name.title = entry.name;
      name.textContent = entry.name;
      const hp = document.createElement("span");
      hp.className = "mc-xray-radar-hp";
      hp.textContent = entry.healthText || "HP ?";
      line.append(dot, name, hp);
      const meta = document.createElement("div");
      meta.className = "mc-xray-radar-meta";
      meta.textContent = [entry.detail || (isIdentifiedPlayer(entry) ? "Jugador" : "Tipo sin identificar"), `ID ${entry.id}`].join(" · ");
      row.append(line, meta);
      if (entry.maxHealth > 0 && entry.health != null) {
        const track = document.createElement("div");
        track.className = "mc-xray-radar-track";
        const fill = document.createElement("div");
        fill.className = "mc-xray-radar-fill";
        fill.style.width = `${Math.max(0, Math.min(100, entry.health / entry.maxHealth * 100))}%`;
        track.appendChild(fill);
        row.appendChild(track);
      }
      fragments.appendChild(row);
    }
    if (entries.length > 60) {
      const extra = document.createElement("div");
      extra.className = "mc-xray-radar-empty";
      extra.textContent = `+${entries.length - 60} entradas adicionales`;
      fragments.appendChild(extra);
    }
  }
  items.replaceChildren(fragments);
  items.scrollTop = previousScroll;
  watchNewPlayers(entries, root);
  state.radarLastRenderAt = Date.now();
}

function startRadar() {
  config.radarEnabled = true;
  save();
  if (state.radarRunning) return true;
  state.radarRunning = true;
  state.radarBaselineDone = false;
  state.radarSeenIds.clear();
  try { renderRadar(); }
  catch (error) { state.lastError = String(error?.message || error); }
  state.radarTimerId = window.setInterval(() => {
    try { renderRadar(); }
    catch (error) { state.lastError = String(error?.message || error); }
  }, radarRefreshMs);
  return true;
}

function stopRadar(options = {}) {
  state.radarRunning = false;
  if (state.radarTimerId != null) window.clearInterval(state.radarTimerId);
  state.radarTimerId = null;
  if (state.radarToastTimerId != null) window.clearTimeout(state.radarToastTimerId);
  state.radarToastTimerId = null;
  state.radarDragCleanup?.();
  document.getElementById(radarRootId)?.remove();
  document.getElementById(radarStyleId)?.remove();
  if (options.persistEnabled !== false) {
    config.radarEnabled = false;
    save();
  }
  return true;
}

function setRadarEnabled(enabled) {
  return enabled ? startRadar() : stopRadar();
}

function setPlayerAlertsEnabled(enabled) {
  config.playerAlertsEnabled = !!enabled;
  save();
  return config.playerAlertsEnabled;
}

function inspectRadar() {
  const battle = getBattleListSnapshot();
  return {
    enabled: state.radarRunning,
    entries: battle.entries.map(e => ({
      ...e,
      kind: isIdentifiedPlayer(e) ? "player" : "unknown",
    })),
    count: battle.entries.length,
    identifiedPlayers: battle.entries.filter(isIdentifiedPlayer).length,
    windowVisible: battle.windowVisible,
    updatesWhileHiddenConfirmed: battle.updatesWhileHiddenConfirmed,
    lastChangedWhileHiddenAt: battle.lastChangedWhileHiddenAt,
    alertsEnabled: config.playerAlertsEnabled,
    lastAlert: state.radarLastAlert,
    note: "Solo Battle List; no detecta coordenadas, criaturas ocultas ni otros pisos.",
  };
}

  function startOverlay() {
    if (state.running) return false;
    state.running = true;
    config.overlayEnabled = true;
    save();
    renderOverlay();
    state.timerId = window.setInterval(() => {
      try { renderOverlay(); }
      catch (error) { state.lastError = String(error?.message || error); }
    }, refreshMs);
    return true;
  }

  function stopOverlay(options = {}) {
    state.running = false;
    if (state.timerId != null) window.clearInterval(state.timerId);
    state.timerId = null;
    clearOverlay();
    if (options.persistEnabled !== false) {
      config.overlayEnabled = false;
      save();
    }
    return true;
  }
  function setOverlayEnabled(enabled) {
    if (enabled) {
      if (state.running) return true;
      return startOverlay();
    }
    return stopOverlay();
  }
  function setSelectedFloor(value) {
    config.selectedFloor = floorValue(value);
    save();
    if (state.running) renderOverlay();
    return config.selectedFloor;
  }

  function formatCreature(creature) {
    return {
      id: creature.id,
      name: creature.name,
      type: creature.type,
      position: { ...creature.__position },
    };
  }

  function inspectSources() {
    const descriptor = Object.getOwnPropertyDescriptor(window, "gameClient");
    const data = readSnapshot();
    const domMarkers = document.querySelectorAll('[data-creature-id][data-x][data-y][data-z]').length;
    return {
      source: data.source,
      available: data.available,
      playerPosition: data.playerPosition,
      creatureCount: data.creatures.length,
      gameClientDescriptor: !descriptor ? "absent" :
        Object.prototype.hasOwnProperty.call(descriptor, "value") ? "data-property" : "protected-accessor",
      runtimeAdapterStats: !!bot.runtimeAdapter?.getStats?.(),
      runtimeAdapterWorld: typeof bot.runtimeAdapter?.getWorldSnapshot === "function",
      domPositionMarkers: domMarkers,
      battleListCount: getBattleListSnapshot().entries.length,
      viewportFound: !!getViewportRect(),
      error: state.lastError,
      note: !data.available
        ? "No hay posiciones verificables. La barra HP/maná no proporciona coordenadas ni pisos."
        : null,
    };
  }

  function status() {
    const data = readSnapshot();
    const me = data.playerPosition;
    const battleList = getBattleListSnapshot();
    const visible = me ? data.creatures.filter(c => near(me, c.__position)) : [];
    const players = visible.filter(c => c.type === 0);
    const monsters = visible.filter(c => c.type !== 0);
    return {
      visibleCreatures: visible.map(formatCreature),
      visiblePlayers: players.map(formatCreature),
      visiblePlayersCurrentFloor: players.filter(c => c.__position.z === me?.z).map(formatCreature),
      visibleMonsters: monsters.map(formatCreature),
      visibleMonstersCurrentFloor: monsters.filter(c => c.__position.z === me?.z).map(formatCreature),
      overlayCreatures: overlayCreaturesFrom(data).map(formatCreature),
      battleListCreatures: battleList.entries,
      battleListWindowVisible: battleList.windowVisible,
      battleListWindowFound: battleList.windowFound,
      battleListUpdatesWhileHiddenConfirmed: battleList.updatesWhileHiddenConfirmed,
      battleListHiddenChangesObserved: battleList.hiddenChangesObserved,
      battleListLastChangedWhileHiddenAt: battleList.lastChangedWhileHiddenAt,
      playerPosition: me,
      dataSource: data.source,
      dataAvailable: data.available,
      dataError: state.lastError,
      config: { ...config },
      overlayRunning: state.running,
      radarRunning: state.radarRunning,
      radarLastRenderAt: state.radarLastRenderAt,
      radarLastAlert: state.radarLastAlert,
    };
  }

  bot.xray = {
    getVisibleCreatures,
    getVisiblePlayers,
    getVisibleMonsters,
    getOverlayCreatures,
    getBattleListCreatures,
    getActiveBattleTargets,
    getSelectedBattleTarget,
    inspectBattleList,
    getRadarEntries,
    inspectRadar,
    startRadar,
    stopRadar,
    setRadarEnabled,
    setPlayerAlertsEnabled,
    setRadarPosition,
    startOverlay,
    stopOverlay,
    setOverlayEnabled,
    setSelectedFloor,
    status,
    config,
    inspectSources,
    // Permite incorporar una fuente futura que entregue
    // {playerPosition:{x,y,z}, creatures:[{id,name,type,position:{x,y,z}}]}.
    setDataProvider(fn) {
      if (fn != null && typeof fn !== "function") return false;
      state.provider = fn || null;
      if (state.running) renderOverlay();
      return true;
    },
  };

  if (config.overlayEnabled) startOverlay();
  else clearOverlay();
  if (config.radarEnabled) startRadar();
  else {
    document.getElementById(radarRootId)?.remove();
    document.getElementById(radarStyleId)?.remove();
  }
  bot.addCleanup?.(() => {
    stopOverlay({ persistEnabled: false });
    stopRadar({ persistEnabled: false });
  });
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installPanicModule = function installPanicModule(bot) {
  const configStorageKey = "minibiaCopilot.panic.config";
  const state = {
    running: false,
    timerId: null,
    lastHealth: null,
    lastTriggerAt: 0,
    lastDamageEventKey: null,
    pendingReturnOrigin: null,
    pendingReturnModules: null,
    returnNotBeforeAt: 0,
    lastThreatAt: 0,
    lastReturnAttemptAt: 0,
  };

  const config = Object.assign(
    {
      tickMs: 200,
      triggerCooldownMs: 4000,
      returnToOriginEnabled: false,
      returnDelayMs: 300000,
      returnDelayJitterMs: 30000,
      returnRetryCooldownMs: 2000,
      unknownPlayerEnabled: false,
      healthLossEnabled: false,
      trustedNames: [],
      gameMasterNames: [],
    },
    bot.storage.get(configStorageKey, {})
  );

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function normalizeName(name) {
    return String(name || "").trim().toLowerCase();
  }

  function normalizeDelayMs(value, fallback = 0) {
    const next = Math.trunc(Number(value));
    return Number.isFinite(next) ? Math.max(0, next) : fallback;
  }

  function normalizePosition(position) {
    const x = Number(position?.x);
    const y = Number(position?.y);
    const z = Number(position?.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return null;
    }

    return { x, y, z };
  }

  function isSamePosition(left, right) {
    return !!left && !!right && left.x === right.x && left.y === right.y && left.z === right.z;
  }

  function getTrustedNames() {
    return Array.from(
      new Set(
        (config.trustedNames || [])
          .map((name) => normalizeName(name))
          .filter(Boolean)
      )
    );
  }

  function getGameMasterNames() {
    return Array.from(
      new Set(
        (config.gameMasterNames || [])
          .map((name) => normalizeName(name))
          .filter(Boolean)
      )
    );
  }

  function getVisiblePlayers() {
    const me = bot.getPlayerPosition();
    const players = bot.xray?.getVisiblePlayers?.() || [];
    if (!me) {
      return players;
    }

    return players.filter((creature) => {
      const z = Number(creature?.__position?.z);
      return Number.isFinite(z) && Math.abs(z - me.z) <= 1;
    });
  }

  function getUnknownVisiblePlayers() {
    const trusted = new Set(getTrustedNames());

    return getVisiblePlayers().filter((creature) => {
      const name = normalizeName(creature?.name);
      return !!name && !trusted.has(name);
    });
  }

  function getTrustedVisiblePlayers() {
    const trusted = new Set(getTrustedNames());

    return getVisiblePlayers().filter((creature) => {
      const name = normalizeName(creature?.name);
      return !!name && trusted.has(name);
    });
  }

  function getVisibleGameMasters() {
    const gameMasters = new Set(getGameMasterNames());

    return getVisiblePlayers().filter((creature) => {
      const name = normalizeName(creature?.name);
      return !!name && gameMasters.has(name);
    });
  }

  function getRecentChannelMessages() {
    return (window.gameClient?.interface?.channelManager?.channels || []).flatMap((channel) =>
      (channel?.__contents || []).map((entry) => ({
        channelName: channel?.name || null,
        message: String(entry?.message || ""),
        time: entry?.__time || null,
      }))
    );
  }

  function parseDamageMessage(entry) {
    const match = entry.message.match(
      /^You lose\s+(\d+)\s+hitpoints\s+due to an attack by\s+(.+?)\.$/i
    );

    if (!match) {
      return null;
    }

    return {
      amount: Number(match[1]),
      attackerName: match[2].trim(),
      time: entry.time,
      channelName: entry.channelName,
      key: `${entry.time || "no-time"}|${entry.message}`,
      message: entry.message,
    };
  }

  function getLatestDamageEvent() {
    const messages = getRecentChannelMessages()
      .map(parseDamageMessage)
      .filter(Boolean)
      .sort((a, b) => {
        const aTime = a.time ? Date.parse(a.time) : 0;
        const bTime = b.time ? Date.parse(b.time) : 0;
        return bTime - aTime;
      });

    return messages[0] || null;
  }

  function getReturnDelayMs() {
    const baseDelayMs = normalizeDelayMs(config.returnDelayMs, 0);
    const jitterMs = normalizeDelayMs(config.returnDelayJitterMs, 0);
    if (!jitterMs) {
      return baseDelayMs;
    }

    const randomOffset = Math.floor(Math.random() * ((jitterMs * 2) + 1)) - jitterMs;
    return Math.max(0, baseDelayMs + randomOffset);
  }

  function clearPendingReturn() {
    state.pendingReturnOrigin = null;
    state.pendingReturnModules = null;
    state.returnNotBeforeAt = 0;
    state.lastThreatAt = 0;
    state.lastReturnAttemptAt = 0;
  }

  function snapshotInterruptedModules() {
    return {
      caveRunning: !!bot.cave?.status?.().running,
      equipRingRunning: !!bot.equipRing?.status?.().running,
    };
  }

  function armPendingReturn(now = Date.now(), origin = normalizePosition(bot.getPlayerPosition())) {
    if (!config.returnToOriginEnabled) {
      clearPendingReturn();
      return;
    }

    if (!state.pendingReturnOrigin && origin) {
      state.pendingReturnOrigin = origin;
      state.pendingReturnModules = snapshotInterruptedModules();
    }

    if (!state.pendingReturnOrigin) {
      return;
    }

    state.lastThreatAt = now;
    state.returnNotBeforeAt = now + getReturnDelayMs();
  }

  function isReturnCoastClear() {
    return !getVisibleGameMasters().length && !getUnknownVisiblePlayers().length;
  }

  function restoreInterruptedModules() {
    if (state.pendingReturnModules?.caveRunning) {
      bot.cave?.start?.();
    }

    if (state.pendingReturnModules?.equipRingRunning) {
      bot.equipRing?.start?.();
      bot.ui?.refreshEquipRingStatus?.();
    }
  }

  function tryReturnToOrigin(now = Date.now()) {
    if (!config.returnToOriginEnabled || !state.pendingReturnOrigin || !state.returnNotBeforeAt) {
      return false;
    }

    if (now < state.returnNotBeforeAt) {
      return false;
    }

    if (!isReturnCoastClear()) {
      return false;
    }

    if (now - state.lastReturnAttemptAt < normalizeDelayMs(config.returnRetryCooldownMs, 2000)) {
      return false;
    }

    const currentPosition = normalizePosition(bot.getPlayerPosition());
    if (isSamePosition(currentPosition, state.pendingReturnOrigin)) {
      bot.log("panic return completed", {
        origin: state.pendingReturnOrigin,
        threatAgeMs: now - state.lastThreatAt,
      });
      restoreInterruptedModules();
      clearPendingReturn();
      return true;
    }

    state.lastReturnAttemptAt = now;
    const moved =
      !!bot.cave?.goToPosition?.(state.pendingReturnOrigin) ||
      !!bot.pz?.goToTile?.({ __position: state.pendingReturnOrigin });

    if (moved) {
      bot.log("panic returning to origin", {
        origin: state.pendingReturnOrigin,
        threatAgeMs: now - state.lastThreatAt,
      });
      return true;
    }

    bot.log("panic return pathing failed", { origin: state.pendingReturnOrigin });
    return false;
  }

  function triggerPanic(reason, details = {}) {
    const now = Date.now();
    armPendingReturn(now);

    if (now - state.lastTriggerAt < config.triggerCooldownMs) {
      return false;
    }

    state.lastTriggerAt = now;
    bot.playAlarm?.();
    bot.log("panic triggered", { reason, ...details });

    if (bot.cave?.stop) {
      bot.cave.stop({ persistEnabled: false });
    }

    if (bot.equipRing?.stop) {
      bot.equipRing.stop({ persistEnabled: false });
      bot.ui?.refreshEquipRingStatus?.();
    }

    return !!bot.pz?.goToHomePz?.();
  }

  function triggerGameMasterKillSwitch(players) {
    const detectedPlayers = (players || []).map((player) => player?.name).filter(Boolean);

    bot.playAlarm?.();
    bot.log("game master kill switch triggered", { players: detectedPlayers });

    if (bot.rune?.stop) {
      bot.rune.stop();
    }

    if (bot.eat?.stop) {
      bot.eat.stop();
    }

    if (bot.invisible?.stop) {
      bot.invisible.stop();
    }

    if (bot.magicShield?.stop) {
      bot.magicShield.stop();
    }

    if (bot.cave?.stop) {
      bot.cave.stop();
    }

    if (bot.attack?.stop) {
      bot.attack.stop();
    }

    if (bot.equipRing?.stop) {
      bot.equipRing.stop();
    }

    clearPendingReturn();
    config.unknownPlayerEnabled = false;
    config.healthLossEnabled = false;
    persistConfig();
    stop();

    bot.ui?.refreshPanicStatus?.();
    bot.ui?.refreshRuneStatus?.();
    bot.ui?.refreshAutoEatStatus?.();
    bot.ui?.refreshAutoInvisibleStatus?.();
    bot.ui?.refreshAutoMagicShieldStatus?.();
    bot.ui?.refreshAutoAttackStatus?.();
    bot.ui?.refreshCaveStatus?.();
    bot.ui?.refreshEquipRingStatus?.();
    return true;
  }

  function checkGameMasters() {
    if (!getGameMasterNames().length) {
      return false;
    }

    const visibleGameMasters = getVisibleGameMasters();
    if (!visibleGameMasters.length) {
      return false;
    }

    return triggerGameMasterKillSwitch(visibleGameMasters);
  }

  function checkUnknownPlayers() {
    if (!config.unknownPlayerEnabled) {
      return false;
    }

    const unknownPlayers = getUnknownVisiblePlayers();
    if (!unknownPlayers.length) {
      return false;
    }

    return triggerPanic("unknown-player", {
      players: unknownPlayers.map((player) => player.name),
    });
  }

  function checkHealthLoss() {
    if (!config.healthLossEnabled) {
      return false;
    }

    const playerState = bot.getPlayerState();
    const currentHealth = Number(playerState?.health ?? 0);

    if (state.lastHealth == null) {
      state.lastHealth = currentHealth;
      return false;
    }

    const lostHealth = currentHealth < state.lastHealth;
    state.lastHealth = currentHealth;

    if (!lostHealth) {
      return false;
    }

    const latestDamageEvent = getLatestDamageEvent();
    if (latestDamageEvent && latestDamageEvent.key !== state.lastDamageEventKey) {
      state.lastDamageEventKey = latestDamageEvent.key;

      const trustedNames = new Set(getTrustedNames());
      const attackerName = normalizeName(latestDamageEvent.attackerName);

      if (attackerName && trustedNames.has(attackerName)) {
        bot.log("ignored health-loss panic because attacker is trusted", {
          attacker: latestDamageEvent.attackerName,
          amount: latestDamageEvent.amount,
          currentHealth,
        });
        return false;
      }

      return triggerPanic("health-loss", {
        currentHealth,
        attacker: latestDamageEvent.attackerName,
        amount: latestDamageEvent.amount,
      });
    }

    const unknownPlayers = getUnknownVisiblePlayers();
    if (!unknownPlayers.length) {
      const trustedPlayers = getTrustedVisiblePlayers();
      if (trustedPlayers.length) {
        bot.log("ignored health-loss panic because only trusted players are nearby", {
          players: trustedPlayers.map((player) => player.name),
          currentHealth,
        });
        return false;
      }
    }

    return triggerPanic("health-loss", { currentHealth });
  }

  function scheduleNextTick() {
    if (!state.running) return;

    state.timerId = window.setTimeout(() => {
      tick();
    }, config.tickMs);
  }

  function tick() {
    if (!state.running) return;

    try {
      const triggered = checkGameMasters() || checkUnknownPlayers() || checkHealthLoss();
      if (!triggered) {
        tryReturnToOrigin();
      }
    } finally {
      scheduleNextTick();
    }
  }

  function shouldRun() {
    return !!(getGameMasterNames().length || config.unknownPlayerEnabled || config.healthLossEnabled);
  }

  function start() {
    if (state.running) {
      return false;
    }

    state.running = true;
    state.lastHealth = Number(bot.getPlayerState()?.health ?? 0);
    state.lastDamageEventKey = getLatestDamageEvent()?.key || null;
    bot.log("panic runner started", { ...config });
    tick();
    return true;
  }

  function stop() {
    if (!state.running && state.timerId == null) {
      state.lastHealth = null;
      return false;
    }

    state.running = false;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    state.lastHealth = null;
    state.lastDamageEventKey = null;
    clearPendingReturn();
    bot.log("panic runner stopped");
    return true;
  }

  function syncRunningState() {
    if (shouldRun()) {
      start();
    } else {
      stop();
    }
  }

  function updateConfig(nextConfig = {}) {
    const next = { ...nextConfig };

    if (Array.isArray(next.trustedNames)) {
      next.trustedNames = next.trustedNames
        .map((name) => String(name || "").trim())
        .filter(Boolean);
    }

    if (Array.isArray(next.gameMasterNames)) {
      next.gameMasterNames = next.gameMasterNames
        .map((name) => String(name || "").trim())
        .filter(Boolean);
    }

    if ("triggerCooldownMs" in next) {
      next.triggerCooldownMs = normalizeDelayMs(next.triggerCooldownMs, config.triggerCooldownMs);
    }

    if ("returnDelayMs" in next) {
      next.returnDelayMs = normalizeDelayMs(next.returnDelayMs, config.returnDelayMs);
    }

    if ("returnDelayJitterMs" in next) {
      next.returnDelayJitterMs = normalizeDelayMs(next.returnDelayJitterMs, config.returnDelayJitterMs);
    }

    if ("returnRetryCooldownMs" in next) {
      next.returnRetryCooldownMs = normalizeDelayMs(
        next.returnRetryCooldownMs,
        config.returnRetryCooldownMs
      );
    }

    Object.assign(config, next);
    if (!config.returnToOriginEnabled) {
      clearPendingReturn();
    }
    persistConfig();
    syncRunningState();
    bot.log("panic runner config updated", { ...config });
    return { ...config };
  }

  function status() {
    return {
      running: state.running,
      config: {
        ...config,
        trustedNames: [...config.trustedNames],
        gameMasterNames: [...config.gameMasterNames],
      },
      visiblePlayers: getVisiblePlayers().map((player) => ({
        id: player.id,
        name: player.name,
        position: player.__position || null,
      })),
      unknownVisiblePlayers: getUnknownVisiblePlayers().map((player) => ({
        id: player.id,
        name: player.name,
        position: player.__position || null,
      })),
      trustedVisiblePlayers: getTrustedVisiblePlayers().map((player) => ({
        id: player.id,
        name: player.name,
        position: player.__position || null,
      })),
      visibleGameMasters: getVisibleGameMasters().map((player) => ({
        id: player.id,
        name: player.name,
        position: player.__position || null,
      })),
      latestDamageEvent: getLatestDamageEvent(),
      lastTriggerAt: state.lastTriggerAt,
      pendingReturn: state.pendingReturnOrigin
        ? {
            origin: { ...state.pendingReturnOrigin },
            modules: state.pendingReturnModules ? { ...state.pendingReturnModules } : null,
            returnNotBeforeAt: state.returnNotBeforeAt,
            lastThreatAt: state.lastThreatAt,
            lastReturnAttemptAt: state.lastReturnAttemptAt,
            coastClear: isReturnCoastClear(),
          }
        : null,
    };
  }

  if (shouldRun()) {
    start();
  }

  bot.panic = {
    start,
    stop,
    status,
    updateConfig,
    getVisiblePlayers,
    getUnknownVisiblePlayers,
    getTrustedVisiblePlayers,
    getVisibleGameMasters,
    getTrustedNames,
    getGameMasterNames,
    config,
  };
};
// Magic Level Trainer — integrado con Runtime Adapter; condición única: maná (%).
// No accede a window.gameClient ni utiliza bot.sendChat().
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installRuneModule = function installRuneModule(bot) {
  "use strict";

  // Nueva clave: evita reutilizar configuraciones antiguas basadas en maná absoluto.
  const configStorageKey = "minibiaCopilot.rune.config.v2";
  const defaults = {
    tickMs: 350,
    runeHotbarSlot: 3,
    minManaPercent: 90,
    runeCooldownMs: 3500,
    confirmMs: 1500,
    enabled: false,
  };

  const config = Object.assign(
    {}, defaults, bot.storage?.get?.(configStorageKey, {}) || {}
  );
  // Configuraciones de versiones previas pudieron contener minHpPercent.
  // Se elimina: este entrenador depende exclusivamente del porcentaje de maná.
  delete config.minHpPercent;

  const state = {
    running: false,
    timerId: null,
    pending: null,
    lastRuneAt: 0,
    lastAttemptAt: 0,
    lastAction: null,
    lastError: null,
    failedAttempts: 0,
  };

  function persistConfig() {
    bot.storage?.set?.(configStorageKey, { ...config });
  }

  function validSlot(value) {
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
  }

  function percent(value) {
    return typeof value === "number" && Number.isFinite(value) &&
      value >= 0 && value <= 100 ? value : null;
  }

  function clamp(value, min, max, fallback) {
    const n = Number(value);
    return Number.isFinite(n)
      ? Math.min(max, Math.max(min, n))
      : fallback;
  }

  function readStats() {
    let player = null;
    try {
      player = bot.runtimeAdapter?.getStats?.() || null;
    } catch (error) {
      state.lastError = `Lectura DOM: ${String(error)}`;
    }

    const manaPercent = percent(player?.manaPercent);

    // Lectura informativa; no usar como fuente de datos del GameClient.
    const foodText = document.querySelector(
      '#skill-window div[skill="food"] .skill'
    )?.textContent?.trim() || null;
    const foodMatch = foodText?.match(/^(\d{1,2}):(\d{2})$/);
    const food = foodMatch
      ? { text: foodText, seconds: Number(foodMatch[1]) * 60 + Number(foodMatch[2]) }
      : { text: foodText, seconds: null };

    return {
      name: player?.name ?? null,
      mana: null,
      manaPercent,
      food,
      source: "runtime-adapter",
    };
  }

  function findSpellButton(slot = config.runeHotbarSlot) {
    const number = validSlot(slot);
    if (!number) return null;

    const key = `F${number}`;
    const matches = Array.from(document.querySelectorAll(".hotbar-item"))
      .filter((element) => {
        if (!element.isConnected || !element.getClientRects().length) return false;
        const style = getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden") return false;
        return element.querySelector(".hotbar-key")?.textContent?.trim() === key;
      });

    // No escoger arbitrariamente si aparecen dos hotbars F3.
    if (matches.length !== 1) return null;

    const button = matches[0];
    const title = String(button.getAttribute("title") || "").trim();

    // Las entradas Use Item son objetos, runas consumibles o fluidos.
    // Para entrenar ML se requiere un hechizo de la hotbar.
    if (!title || /^use item$/i.test(title) || /^use on/i.test(title)) {
      return null;
    }

    return button;
  }

  function inspectHotbarSlot(slot = config.runeHotbarSlot) {
    const number = validSlot(slot);
    if (!number) return [];
    return Array.from(document.querySelectorAll(".hotbar-item"))
      .filter((node) => node.querySelector(".hotbar-key")
        ?.textContent?.trim() === `F${number}`)
      .map((node) => ({
        key: `F${number}`,
        title: node.getAttribute("title") || "",
        visible: !!(node.isConnected && node.getClientRects().length),
        spellSupported: findSpellButton(number) === node,
      }));
  }

  function canMakeRune(stats = readStats(), now = Date.now()) {
    return !!(
      stats.manaPercent !== null &&
      stats.manaPercent >= config.minManaPercent &&
      state.pending === null &&
      now - state.lastAttemptAt >= config.runeCooldownMs
    );
  }

  function resolvePending(stats, now) {
    const pending = state.pending;
    if (!pending) return;
    if (now - pending.attemptedAt < config.confirmMs) return;

    // Hechizos de entrenamiento consumen maná. No basta con que click() no falle.
    const decreased = stats.manaPercent !== null &&
      pending.manaBefore !== null &&
      stats.manaPercent < pending.manaBefore;

    state.lastAction = {
      key: pending.key,
      title: pending.title,
      at: new Date(pending.attemptedAt).toISOString(),
      manaBefore: pending.manaBefore,
      manaAfter: stats.manaPercent,
      confirmed: decreased,
    };
    state.pending = null;

    if (decreased) {
      state.lastRuneAt = now;
      state.failedAttempts = 0;
    } else {
      state.failedAttempts += 1;
      if (state.failedAttempts >= 2) {
        stop({ reason: "Dos intentos sin consumo de maná confirmado; entrenador detenido." });
      }
    }
  }

  function tryMakeRune() {
    const now = Date.now();
    const stats = readStats();

    resolvePending(stats, now);
    if (!state.running || state.pending || !canMakeRune(stats, now)) return false;

    const button = findSpellButton();
    if (!button) {
      stop({ reason: `No se detectó un único hechizo en F${config.runeHotbarSlot}.` });
      return false;
    }

    state.pending = {
      attemptedAt: now,
      key: `F${config.runeHotbarSlot}`,
      title: button.getAttribute("title") || "",
      manaBefore: stats.manaPercent,
    };
    state.lastAttemptAt = now;

    try {
      button.click();
      return true;
    } catch (error) {
      state.pending = null;
      stop({ reason: `Error activando hotbar: ${String(error)}` });
      return false;
    }
  }

  function tick() {
    if (!state.running) return;
    try {
      tryMakeRune();
    } catch (error) {
      stop({ reason: `Error del entrenador: ${String(error)}` });
    } finally {
      if (state.running) {
        state.timerId = window.setTimeout(
          tick, Math.max(250, Number(config.tickMs) || 350)
        );
      }
    }
  }

  function start(overrides = {}) {
    if (state.running) return false;
    updateConfig({ ...overrides, enabled: false });

    const stats = readStats();
    if (stats.manaPercent === null) {
      state.lastError = "Runtime Adapter no proporciona porcentaje de maná.";
      return false;
    }
    if (!findSpellButton()) {
      state.lastError = `F${config.runeHotbarSlot} no es un hechizo válido o es ambiguo.`;
      return false;
    }
    state.lastError = null;
    state.failedAttempts = 0;
    state.running = true;
    config.enabled = true;
    persistConfig();
    tick();
    return true;
  }

  function stop(options = {}) {
    state.running = false;
    if (state.timerId !== null) window.clearTimeout(state.timerId);
    state.timerId = null;
    state.pending = null;
    config.enabled = false;
    persistConfig();
    if (options.reason) state.lastError = options.reason;
    return true;
  }

  function updateConfig(next = {}) {
    const patch = { ...next };
    if (Object.prototype.hasOwnProperty.call(patch, "runeHotbarSlot")) {
      patch.runeHotbarSlot = validSlot(patch.runeHotbarSlot) ?? config.runeHotbarSlot;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "minManaPercent")) {
      patch.minManaPercent = clamp(patch.minManaPercent, 1, 100, config.minManaPercent);
    }
    // Ignorar el parámetro legado de HP, aunque lo envíe otro módulo.
    delete patch.minHpPercent;
    if (Object.prototype.hasOwnProperty.call(patch, "runeCooldownMs")) {
      patch.runeCooldownMs = clamp(patch.runeCooldownMs, 2000, 60000, config.runeCooldownMs);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "confirmMs")) {
      patch.confirmMs = clamp(patch.confirmMs, 800, 10000, config.confirmMs);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "tickMs")) {
      patch.tickMs = clamp(patch.tickMs, 250, 10000, config.tickMs);
    }
    // Nunca activar por un updateConfig aislado; solo start() inicia acciones.
    delete patch.enabled;
    Object.assign(config, patch);
    persistConfig();
    return { ...config };
  }

  function status() {
    return {
      running: state.running,
      config: { ...config },
      stats: readStats(),
      lastRuneAt: state.lastRuneAt,
      lastAttemptAt: state.lastAttemptAt,
      lastAction: state.lastAction,
      lastError: state.lastError,
      pending: state.pending ? { ...state.pending } : null,
      failedAttempts: state.failedAttempts,
      hotbar: inspectHotbarSlot(),
    };
  }

  // APIs anteriores conservadas; alimentación pertenece al módulo Auto Eat.
  const startAutoEat = (overrides = {}) => bot.eat?.start?.(overrides) ?? false;
  const stopAutoEat = () => bot.eat?.stop?.() ?? false;
  const tryEat = () => bot.eat?.tryEat?.() ?? false;

  bot.rune = {
    start, stop, status, updateConfig, readStats,
    canMakeRune, tryMakeRune, inspectHotbarSlot, findSpellButton,
    startAutoEat, stopAutoEat, tryEat,
    config,
  };
  bot.startRuneLoop = start;
  bot.stopRuneLoop = stop;
  bot.startAutoEat = startAutoEat;
  bot.stopAutoEat = stopAutoEat;
  bot.addCleanup?.(() => stop());
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installHealModule = function installHealModule(bot) {
  "use strict";

  const configStorageKey = "minibiaCopilot.heal.config";
  const defaults = {
    tickMs: 300,
    healCooldownMs: 3000,
    healRetryMs: 3000,
    healConfirmMs: 1500,
    minHp: 250,               // Campo antiguo, conservado para compatibilidad.
    minHpPercent: 60,         // Porcentaje real que controla Auto Heal.
    hpHotbarSlot: 1,
    // Dos reglas de HP; el selector de tipo ya no existe.
    priorityHealEnabled: false,  // La regla prioritaria se activa explícitamente.
    priorityHpPercent: 35,
    priorityHotbarSlot: 3,
    minMana: 150,              // Conservado para compatibilidad; requiere maná absoluto.
    minManaPercent: 25,        // El Runtime Adapter actual solo proporciona porcentaje.
    manaEnabled: false,        // Evita consumir pociones de maná sin autorización explícita.
    manaHotbarSlot: 2,
    enabled: false,
  };

  const config = Object.assign({}, defaults, bot.storage.get(configStorageKey, {}) || {});
  // Limpiar la configuración obsoleta de V4.
  delete config.healMode;
  const state = {
    running: false,
    monitorOnly: false,
    timerId: null,
    pendingAttempt: null,
    lastHpHealAt: 0,
    lastManaHealAt: 0,
    lastHpAttemptAt: 0,
    lastManaAttemptAt: 0,
    lastResult: null,
    lastDecision: null,
    lastAction: null,
    lastError: null,
    failedAttempts: 0,
  };

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function normalizeHotbarSlot(value) {
    const slot = Number(value);
    return Number.isInteger(slot) && slot >= 1 && slot <= 12 ? slot : null;
  }

  function boundedNumber(value, min, max) {
    return typeof value === "number" && Number.isFinite(value) &&
      value >= min && value <= max ? value : null;
  }

  function readStats() {
    // Nunca consultar gameClient ni getters protegidos.
    let raw = null;
    try {
      raw = bot.runtimeAdapter?.getStats?.() || null;
    } catch (error) {
      state.lastError = "Runtime Adapter: " + String(error);
    }

    const current = boundedNumber(raw?.health, 0, Number.MAX_SAFE_INTEGER);
    const maximum = boundedNumber(raw?.maxHealth, 1, Number.MAX_SAFE_INTEGER);
    const hp = current !== null && maximum !== null && current <= maximum
      ? { current, max: maximum } : null;

    const manaCurrent = boundedNumber(raw?.mana, 0, Number.MAX_SAFE_INTEGER);
    const manaMaximum = boundedNumber(raw?.maxMana, 1, Number.MAX_SAFE_INTEGER);
    const mana = manaCurrent !== null && manaMaximum !== null && manaCurrent <= manaMaximum
      ? { current: manaCurrent, max: manaMaximum } : null;

    return {
      name: raw?.name || null,
      hp,
      mana,
      manaPercent: boundedNumber(raw?.manaPercent, 0, 100),
      source: hp || mana ? "runtime-adapter" : "unavailable",
    };
  }

  function hpPercent(stats) {
    return stats.hp ? (stats.hp.current / stats.hp.max) * 100 : null;
  }

  function hpRules(stats) {
    const percent = hpPercent(stats);
    const valid = percent !== null && stats.hp.current > 0 && stats.hp.current < stats.hp.max;
    const normalLimit = Math.min(100, Math.max(0, Number(config.minHpPercent) || 0));
    const priorityLimit = Math.min(100, Math.max(0, Number(config.priorityHpPercent) || 0));
    return {
      normal: valid && percent <= normalLimit,
      priority: valid && !!config.priorityHealEnabled && percent <= priorityLimit,
    };
  }

  function evaluateDom(stats = readStats()) {
    const rules = hpRules(stats);
    const hpRequired = stats.hp ? rules.normal || rules.priority : null;
    let manaRequired = null;
    if (config.manaEnabled) {
      if (stats.manaPercent !== null) {
        manaRequired = stats.manaPercent <= Math.min(100, Math.max(0, Number(config.minManaPercent) || 0));
      } else if (stats.mana) {
        manaRequired = stats.mana.current <= Math.max(0, Number(config.minMana) || 0);
      }
    }
    return {
      available: !!stats.hp,
      name: stats.name,
      health: stats.hp?.current ?? null,
      maxHealth: stats.hp?.max ?? null,
      healthPercent: stats.hp ? Math.round(hpPercent(stats) * 100) / 100 : null,
      mana: stats.mana?.current ?? null,
      maxMana: stats.mana?.max ?? null,
      manaPercent: stats.manaPercent,
      minHpPercent: config.minHpPercent,
      priorityHealEnabled: !!config.priorityHealEnabled,
      priorityHpPercent: config.priorityHpPercent,
      normalHotbarSlot: config.hpHotbarSlot,
      priorityHotbarSlot: config.priorityHotbarSlot,
      shouldHealNormal: stats.hp ? rules.normal : null,
      shouldHealPriority: stats.hp ? rules.priority : null,
      shouldHeal: hpRequired,
      shouldRefillMana: manaRequired,
      actionExecuted: false,
      source: stats.source,
    };
  }

  function isVisibleHotbarButton(node) {
    if (!node?.isConnected || node.getClientRects().length === 0) return false;
    const style = getComputedStyle(node);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  // Inspecciona el texto que Minibia publica en el propio botón.
  // No mantiene una lista de magias y no lee GameClient ni propiedades protegidas.
  // Si no hay evidencia de curación, no selecciona el botón automáticamente.
  function detectHotbarAction(node) {
    const title = String(node?.getAttribute("title") || "").trim();
    if (title === "Use Item") return "potion";
    if (!title) return null;

    // Ejemplos aceptados: "Ultimate Healing: Heals all damage",
    // "Exura Vita: Restores health", "Curación: Recupera vida".
    // Excluye etiquetas que indiquen un objeto o una acción ofensiva.
    const healingText = /\bheal(?:s|ed|ing)?\b|\b(?:restor(?:e|es|ed|ing)|recover(?:s|ed|ing)?|regenerat(?:e|es|ed|ing))\s+(?:hp|health|life)\b|\bexura\b|\bcuraci[oó]n\b|\bcura(?:r)?\b|\b(?:recupera|restaura)(?:r)?\s+vida\b/i;
    const negativeText = /\b(?:deal(?:s)?\s+damage|damage\s+to|attack|fireball|summon|teleport)\b/i;

    return healingText.test(title) && !negativeText.test(title)
      ? "spell"
      : null;
  }

  function matchesHealMode(node, mode = "auto") {
    const detected = detectHotbarAction(node);
    return detected !== null && (mode === "auto" || detected === mode);
  }

  function findHotbarButton(slot, mode = "auto") {
    const normalized = normalizeHotbarSlot(slot);
    if (!normalized) return null;
    const hotkey = "F" + normalized;
    const found = Array.from(document.querySelectorAll(".hotbar-item"))
      .filter((node) => isVisibleHotbarButton(node) &&
        node.querySelector(".hotbar-key")?.textContent?.trim() === hotkey &&
        matchesHealMode(node, mode));
    // Evitar selecciones ambiguas (varias hotbars o presets visibles).
    return found.length === 1 ? found[0] : null;
  }

  function inspectHotbarSlot(slot) {
    const normalized = normalizeHotbarSlot(slot);
    if (!normalized) return [];
    return Array.from(document.querySelectorAll(".hotbar-item"))
      .filter((node) => isVisibleHotbarButton(node) &&
        node.querySelector(".hotbar-key")?.textContent?.trim() === "F" + normalized)
      .map((node) => ({
        key: "F" + normalized,
        title: node.getAttribute("title"),
        text: node.textContent?.trim().slice(0, 90) || "",
        detectedType: detectHotbarAction(node),
        autoSupported: matchesHealMode(node, "auto"),
        potionSupported: matchesHealMode(node, "potion"),
        spellSupported: matchesHealMode(node, "spell"),
      }));
  }

  function readItemCount(button) {
    const value = button?.querySelector(".hotbar-text")?.getAttribute("data-count");
    return typeof value === "string" && /^\d+$/.test(value) ? Number(value) : null;
  }

  function attempt(kind, slot, stats, now, rule = null) {
    const button = findHotbarButton(slot, kind === "hp" ? "auto" : "potion");
    const actionType = button ? detectHotbarAction(button) : null;
    if (!button) {
      stop({ reason: "F" + slot + " no tiene un botón compatible y único. Consulta heal.inspectHotbarSlot(" + slot + ")." });
      return false;
    }

    // 'Use Item' es ambiguo: puede ser poción o runa. Debe estar configurado para curarse a sí mismo.
    const countBefore = actionType === "potion" ? readItemCount(button) : null;
    if (actionType === "potion" && countBefore === 0) {
      stop({ reason: "No quedan objetos en F" + slot });
      return false;
    }

    state.pendingAttempt = {
      kind,
      rule,
      slot,
      actionType,
      buttonTitle: button.getAttribute("title"),
      attemptedAt: now,
      hpBefore: stats.hp?.current ?? null,
      manaBefore: stats.mana?.current ?? null,
      manaPercentBefore: stats.manaPercent,
      countBefore,
    };
    if (kind === "hp") state.lastHpAttemptAt = now;
    else state.lastManaAttemptAt = now;

    try {
      button.click();
      return true;
    } catch (error) {
      state.pendingAttempt = null;
      stop({ reason: "No se pudo activar F" + slot + ": " + String(error) });
      return false;
    }
  }

  function verifyPending(stats, now) {
    const pending = state.pendingAttempt;
    if (!pending) return false;
    if (now - pending.attemptedAt < Math.max(1200, Number(config.healConfirmMs) || 1500)) {
      return true;
    }

    const countAfter = pending.actionType === "potion"
      ? readItemCount(findHotbarButton(pending.slot, "potion"))
      : null;
    const itemConsumed = pending.actionType === "potion" &&
      pending.countBefore !== null && countAfter !== null &&
      countAfter < pending.countBefore;
    const hpIncreased = stats.hp && pending.hpBefore !== null &&
      stats.hp.current > pending.hpBefore;
    const manaIncreased = stats.mana && pending.manaBefore !== null &&
      stats.mana.current > pending.manaBefore;
    const manaPercentIncreased = stats.manaPercent !== null &&
      pending.manaPercentBefore !== null && stats.manaPercent > pending.manaPercentBefore;

    const confirmed = !!(itemConsumed || (pending.kind === "hp"
      ? hpIncreased : (manaIncreased || manaPercentIncreased)));

    state.lastAction = {
      kind: pending.kind,
      rule: pending.rule,
      slot: pending.slot,
      actionType: pending.actionType,
      buttonTitle: pending.buttonTitle,
      attemptedAt: new Date(pending.attemptedAt).toISOString(),
      hpBefore: pending.hpBefore,
      hpAfter: stats.hp?.current ?? null,
      manaPercentBefore: pending.manaPercentBefore,
      manaPercentAfter: stats.manaPercent,
      countBefore: pending.countBefore,
      countAfter,
      confirmed,
    };
    state.pendingAttempt = null;

    if (confirmed) {
      state.failedAttempts = 0;
      if (pending.kind === "hp") state.lastHpHealAt = now;
      else state.lastManaHealAt = now;
    } else {
      state.failedAttempts++;
      if (state.failedAttempts >= 50) {
        stop({ reason: "Dos usos sin efecto confirmado; Auto Heal detenido" });
      }
    }
    return false;
  }

  // La prioridad no depende del orden de los cuadros: la regla de emergencia
  // siempre se evalúa primero. Si una magia no tiene maná (0%), se prueba la normal.
  function selectHpRule(now, stats) {
    if (!stats.hp || stats.hp.current <= 0 || stats.hp.current >= stats.hp.max ||
        state.pendingAttempt ||
        now - state.lastHpAttemptAt < Math.max(3000, Number(config.healCooldownMs) || 0)) {
      return null;
    }

    const rules = hpRules(stats);
    const candidates = [
      { name: "priority", eligible: rules.priority, slot: config.priorityHotbarSlot },
      { name: "normal", eligible: rules.normal, slot: config.hpHotbarSlot },
    ];
    for (const rule of candidates) {
      if (!rule.eligible || !normalizeHotbarSlot(rule.slot)) continue;
      const button = findHotbarButton(rule.slot, "auto");
      // Cuando hay datos de maná y llega a cero, omitir magias; permitir ítems de curación.
      if (button && detectHotbarAction(button) === "spell" && stats.manaPercent === 0) continue;
      return rule;
    }
    return null;
  }

  function canUseHpHeal(now = Date.now(), stats = readStats()) {
    return !!selectHpRule(now, stats);
  }

  function canUseManaHeal(now = Date.now(), stats = readStats()) {
    const needed = evaluateDom(stats).shouldRefillMana;
    return !!(
      stats.hp && stats.hp.current > 0 &&
      config.manaEnabled && needed === true &&
      normalizeHotbarSlot(config.manaHotbarSlot) &&
      !state.pendingAttempt &&
      now - state.lastManaAttemptAt >= Math.max(3000, Number(config.healCooldownMs) || 0)
    );
  }

  function triggerHpHeal(now = Date.now(), stats = readStats()) {
    const rule = selectHpRule(now, stats);
    return !!rule && attempt("hp", rule.slot, stats, now, rule.name);
  }

  function triggerManaHeal(now = Date.now(), stats = readStats()) {
    return canUseManaHeal(now, stats) && attempt("mana", config.manaHotbarSlot, stats, now);
  }

  function tryHeal() {
    const now = Date.now();
    const stats = readStats();
    const result = evaluateDom(stats);
    state.lastResult = result;
    state.lastDecision = result.shouldHeal;

    if (state.pendingAttempt) {
      verifyPending(stats, now);
      return false;
    }

    if (!state.running || state.monitorOnly || !config.enabled) return false;
    if (triggerHpHeal(now, stats)) return true;
    if (!state.running) return false;
    return triggerManaHeal(now, stats);
  }

  function tick() {
    if (!state.running) return;
    try {
      tryHeal();
    } catch (error) {
      stop({ reason: "Error del monitor: " + String(error) });
    } finally {
      if (state.running) {
        state.timerId = window.setTimeout(tick, Math.max(250, Number(config.tickMs) || 300));
      }
    }
  }

  function start(overrides = {}) {
    if (state.running && !state.monitorOnly) return false;
    if (state.running && state.monitorOnly) stop({ persistEnabled: false });
    updateConfig({ ...overrides, enabled: true });

    const first = evaluateDom();
    if (!first.available) {
      config.enabled = false;
      persistConfig();
      state.lastError = "No hay HP válido en Runtime Adapter";
      return false;
    }
    if (!findHotbarButton(config.hpHotbarSlot, "auto")) {
      config.enabled = false;
      persistConfig();
      state.lastError = "F" + config.hpHotbarSlot + " no contiene una curación reconocible y única";
      return false;
    }
    if (config.priorityHealEnabled) {
      if (config.priorityHotbarSlot === config.hpHotbarSlot) {
        config.enabled = false;
        persistConfig();
        state.lastError = "La curación normal y la prioritaria deben utilizar teclas diferentes";
        return false;
      }
      if (!findHotbarButton(config.priorityHotbarSlot, "auto")) {
        config.enabled = false;
        persistConfig();
        state.lastError = "F" + config.priorityHotbarSlot + " no contiene una curación prioritaria reconocible y única";
        return false;
      }
    }
    if (config.manaEnabled && (
      config.manaHotbarSlot === config.hpHotbarSlot ||
      (config.priorityHealEnabled && config.manaHotbarSlot === config.priorityHotbarSlot)
    )) {
      config.enabled = false;
      persistConfig();
      state.lastError = "Configura teclas diferentes para curación y maná";
      return false;
    }
    if (config.manaEnabled && !findHotbarButton(config.manaHotbarSlot, "potion")) {
      config.enabled = false;
      persistConfig();
      state.lastError = "El slot de maná no es un botón Use Item visible y único";
      return false;
    }

    state.running = true;
    state.monitorOnly = false;
    state.failedAttempts = 0;
    state.lastError = null;
    tick();
    return true;
  }

  function startMonitor() {
    if (state.running) return false;
    state.running = true;
    state.monitorOnly = true;
    state.lastError = null;
    tick();
    return true;
  }

  function stop(options = {}) {
    state.running = false;
    state.monitorOnly = false;
    if (state.timerId !== null) window.clearTimeout(state.timerId);
    state.timerId = null;
    state.pendingAttempt = null;
    if (options.persistEnabled !== false) {
      config.enabled = false;
      persistConfig();
    }
    if (options.reason) state.lastError = options.reason;
    return true;
  }

  function status() {
    return {
      running: state.running,
      monitorOnly: state.monitorOnly,
      config: { ...config },
      detectedHealType: detectHotbarAction(findHotbarButton(config.hpHotbarSlot, "auto")),
      detectedPriorityHealType: config.priorityHealEnabled
        ? detectHotbarAction(findHotbarButton(config.priorityHotbarSlot, "auto"))
        : null,
      stats: readStats(),
      lastResult: state.lastResult,
      lastDecision: state.lastDecision,
      lastAction: state.lastAction,
      lastError: state.lastError,
      failedAttempts: state.failedAttempts,
      pendingHpAttempt: state.pendingAttempt?.kind === "hp" ? { ...state.pendingAttempt } : null,
      pendingManaAttempt: state.pendingAttempt?.kind === "mana" ? { ...state.pendingAttempt } : null,
      lastHpHealAt: state.lastHpHealAt,
      lastManaHealAt: state.lastManaHealAt,
      lastHpAttemptAt: state.lastHpAttemptAt,
      lastManaAttemptAt: state.lastManaAttemptAt,
    };
  }

  function updateConfig(next = {}) {
    const patch = { ...next };
    // healMode ya no se configura: todas las reglas detectan automáticamente.
    delete patch.healMode;
    for (const prop of ["hpHotbarSlot", "priorityHotbarSlot", "manaHotbarSlot"]) {
      if (Object.prototype.hasOwnProperty.call(patch, prop)) {
        patch[prop] = normalizeHotbarSlot(patch[prop]) ?? config[prop];
      }
    }
    for (const prop of ["minHp", "minMana"]) {
      if (Object.prototype.hasOwnProperty.call(patch, prop)) {
        patch[prop] = Math.max(0, Number(patch[prop]) || 0);
      }
    }
    for (const prop of ["minHpPercent", "priorityHpPercent"]) {
      if (Object.prototype.hasOwnProperty.call(patch, prop)) {
        patch[prop] = Math.min(100, Math.max(0, Number(patch[prop]) || 0));
      }
    }
    if (Object.prototype.hasOwnProperty.call(patch, "priorityHealEnabled")) {
      patch.priorityHealEnabled = !!patch.priorityHealEnabled;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "minManaPercent")) {
      patch.minManaPercent = Math.min(100, Math.max(0, Number(patch.minManaPercent) || 0));
    }
    if (Object.prototype.hasOwnProperty.call(patch, "manaEnabled")) {
      patch.manaEnabled = !!patch.manaEnabled;
    }
    for (const [prop, floor] of [
      ["tickMs", 250], ["healCooldownMs", 3000],
      ["healRetryMs", 200], ["healConfirmMs", 1200]
    ]) {
      if (Object.prototype.hasOwnProperty.call(patch, prop)) {
        patch[prop] = Math.max(floor, Number(patch[prop]) || floor);
      }
    }
    Object.assign(config, patch);
    persistConfig();
    return { ...config };
  }

  bot.heal = {
    start, stop, status, updateConfig, readStats, evaluateDom, tryHeal,
    canUseHpHeal, canUseManaHeal, triggerHpHeal, triggerManaHeal,
    normalizeHotbarSlot, inspectHotbarSlot, config,
    // Alias de compatibilidad: todos usan un único temporizador.
    domMonitor: {
      start: startMonitor,
      stop,
      check: () => evaluateDom(),
      status: () => ({ ...status(), running: state.running }),
    },
    autoDomHeal: { start, stop, status },
  };

  if (typeof bot.addCleanup === "function") {
    bot.addCleanup(() => stop({ persistEnabled: false }));
  }
  // No autoencender tras recompilar: verificar personaje y ranuras al iniciar manualmente.
  if (config.enabled) {
    config.enabled = false;
    persistConfig();
  }
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installAutoInvisibleModule = function installAutoInvisibleModule(bot) {
  const configStorageKey = "minibiaCopilot.invisible.config";
  const INVISIBLE_CONDITION_ID = 4;
  const state = {
    running: false,
    timerId: null,
    lastCastAt: 0,
  };
  let resumeListenersAttached = false;

  const config = Object.assign(
    {
      tickMs: 250,
      spellWords: "utana vid",
      recastCooldownMs: 1000,
      enabled: false,
    },
    bot.storage.get(configStorageKey, {})
  );
  config.tickMs = 250;

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function getInvisibleConditionId() {
    return window.ConditionManager?.prototype?.INVISIBLE ?? INVISIBLE_CONDITION_ID;
  }

  function isInvisibleActive() {
    const player = window.gameClient?.player;
    const conditions = player?.conditions;
    const invisibleConditionId = getInvisibleConditionId();

    if (conditions?.has) {
      return conditions.has(invisibleConditionId);
    }

    if (player?.hasCondition) {
      return player.hasCondition(invisibleConditionId);
    }

    return false;
  }

  function getGateStatus(now = Date.now()) {
    const cooldownRemainingMs = Math.max(0, config.recastCooldownMs - (now - state.lastCastAt));
    const cooldownReady = cooldownRemainingMs === 0;
    const invisibleActive = isInvisibleActive();

    return {
      invisibleActive,
      cooldownReady,
      cooldownRemainingMs,
      canCast: !invisibleActive && cooldownReady,
    };
  }

  function canCastInvisible(now = Date.now()) {
    return getGateStatus(now).canCast;
  }

  function tryCastInvisible(now = Date.now()) {
    if (!config.enabled || !canCastInvisible(now)) {
      return false;
    }

    const sent = bot.sendChat(config.spellWords);
    if (sent) {
      state.lastCastAt = now;
      bot.log("cast invisible spell", { spellWords: config.spellWords });
    }

    return sent;
  }

  function scheduleNextTick() {
    if (!state.running) return;

    state.timerId = window.setTimeout(() => {
      tick();
    }, config.tickMs);
  }

  function runImmediateTick() {
    if (!state.running) return;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    tick();
  }

  function handleResume() {
    if (document.hidden) {
      return;
    }

    runImmediateTick();
  }

  function attachResumeListeners() {
    if (resumeListenersAttached) {
      return;
    }

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);
    window.addEventListener("pageshow", handleResume);
    resumeListenersAttached = true;
  }

  function detachResumeListeners() {
    if (!resumeListenersAttached) {
      return;
    }

    document.removeEventListener("visibilitychange", handleResume);
    window.removeEventListener("focus", handleResume);
    window.removeEventListener("pageshow", handleResume);
    resumeListenersAttached = false;
  }

  function tick() {
    if (!state.running) return;

    try {
      tryCastInvisible();
    } catch (error) {
      bot.log("auto invisible tick failed", error?.message || error);
    } finally {
      scheduleNextTick();
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    config.tickMs = 250;
    persistConfig();

    if (state.running) {
      bot.log("auto invisible already running");
      return false;
    }

    state.running = true;
    attachResumeListeners();
    bot.log("auto invisible started", { ...config });
    tick();
    return true;
  }

  function stop(options = {}) {
    const shouldPersistEnabled = options.persistEnabled !== false;
    state.running = false;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    detachResumeListeners();

    if (shouldPersistEnabled) {
      config.enabled = false;
      persistConfig();
    }

    bot.log("auto invisible stopped");
    return true;
  }

  function status() {
    return {
      running: state.running,
      config: { ...config },
      gates: getGateStatus(),
      lastCastAt: state.lastCastAt,
    };
  }

  function updateConfig(nextConfig = {}) {
    if (Object.prototype.hasOwnProperty.call(nextConfig, "spellWords")) {
      nextConfig.spellWords = String(nextConfig.spellWords || "").trim() || config.spellWords;
    }

    if (Object.prototype.hasOwnProperty.call(nextConfig, "recastCooldownMs")) {
      nextConfig.recastCooldownMs = Math.max(0, Number(nextConfig.recastCooldownMs) || 0);
    }

    Object.assign(config, nextConfig);
    config.tickMs = 250;
    persistConfig();
    bot.log("auto invisible config updated", { ...config });
    return { ...config };
  }

  if (config.enabled) {
    start();
  }

  bot.invisible = {
    start,
    stop,
    status,
    updateConfig,
    isInvisibleActive,
    canCastInvisible,
    tryCastInvisible,
    config,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installAutoMagicShieldModule = function installAutoMagicShieldModule(bot) {
  const configStorageKey = "minibiaCopilot.magicShield.config";
  const MAGIC_SHIELD_FALLBACK_DURATION_MS = 180000;
  const state = {
    running: false,
    timerId: null,
    lastCastAt: 0,
    assumedActiveUntil: 0,
  };
  let resumeListenersAttached = false;

  const config = Object.assign(
    {
      tickMs: 250,
      spellWords: "utamo vita",
      recastCooldownMs: 1000,
      enabled: false,
    },
    bot.storage.get(configStorageKey, {})
  );
  config.tickMs = 250;

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function getMagicShieldConditionId() {
    const conditionManagerPrototype = window.ConditionManager?.prototype;
    const playerConditions = window.gameClient?.player?.conditions;
    const candidateKeys = [
      "MAGIC_SHIELD",
      "MANA_SHIELD",
      "MAGICSHIELD",
      "MANASHIELD",
      "UTAMO_VITA",
    ];

    for (const key of candidateKeys) {
      const value = conditionManagerPrototype?.[key] ?? playerConditions?.[key];
      if (typeof value === "number" && Number.isFinite(value)) {
        return value;
      }
    }

    return null;
  }

  function isMagicShieldActive(now = Date.now()) {
    const player = window.gameClient?.player;
    const conditions = player?.conditions;
    const magicShieldConditionId = getMagicShieldConditionId();

    if (magicShieldConditionId != null) {
      if (conditions?.has) {
        return conditions.has(magicShieldConditionId);
      }

      if (player?.hasCondition) {
        return player.hasCondition(magicShieldConditionId);
      }
    }

    return now < state.assumedActiveUntil;
  }

  function getGateStatus(now = Date.now()) {
    const cooldownRemainingMs = Math.max(0, config.recastCooldownMs - (now - state.lastCastAt));
    const cooldownReady = cooldownRemainingMs === 0;
    const magicShieldActive = isMagicShieldActive(now);

    return {
      magicShieldActive,
      cooldownReady,
      cooldownRemainingMs,
      canCast: !magicShieldActive && cooldownReady,
    };
  }

  function canCastMagicShield(now = Date.now()) {
    return getGateStatus(now).canCast;
  }

  function tryCastMagicShield(now = Date.now()) {
    if (!config.enabled || !canCastMagicShield(now)) {
      return false;
    }

    const sent = bot.sendChat(config.spellWords);
    if (sent) {
      state.lastCastAt = now;
      state.assumedActiveUntil = now + MAGIC_SHIELD_FALLBACK_DURATION_MS;
      bot.log("cast magic shield spell", { spellWords: config.spellWords });
    }

    return sent;
  }

  function scheduleNextTick() {
    if (!state.running) return;

    state.timerId = window.setTimeout(() => {
      tick();
    }, config.tickMs);
  }

  function runImmediateTick() {
    if (!state.running) return;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    tick();
  }

  function handleResume() {
    if (document.hidden) {
      return;
    }

    runImmediateTick();
  }

  function attachResumeListeners() {
    if (resumeListenersAttached) {
      return;
    }

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);
    window.addEventListener("pageshow", handleResume);
    resumeListenersAttached = true;
  }

  function detachResumeListeners() {
    if (!resumeListenersAttached) {
      return;
    }

    document.removeEventListener("visibilitychange", handleResume);
    window.removeEventListener("focus", handleResume);
    window.removeEventListener("pageshow", handleResume);
    resumeListenersAttached = false;
  }

  function tick() {
    if (!state.running) return;

    try {
      tryCastMagicShield();
    } catch (error) {
      bot.log("auto magic shield tick failed", error?.message || error);
    } finally {
      scheduleNextTick();
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    config.tickMs = 250;
    persistConfig();

    if (state.running) {
      bot.log("auto magic shield already running");
      return false;
    }

    state.running = true;
    attachResumeListeners();
    bot.log("auto magic shield started", { ...config });
    tick();
    return true;
  }

  function stop(options = {}) {
    const shouldPersistEnabled = options.persistEnabled !== false;
    state.running = false;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    detachResumeListeners();

    if (shouldPersistEnabled) {
      config.enabled = false;
      persistConfig();
    }

    bot.log("auto magic shield stopped");
    return true;
  }

  function status() {
    return {
      running: state.running,
      config: { ...config },
      gates: getGateStatus(),
      lastCastAt: state.lastCastAt,
      assumedActiveUntil: state.assumedActiveUntil,
    };
  }

  function updateConfig(nextConfig = {}) {
    if (Object.prototype.hasOwnProperty.call(nextConfig, "spellWords")) {
      nextConfig.spellWords = String(nextConfig.spellWords || "").trim() || config.spellWords;
    }

    if (Object.prototype.hasOwnProperty.call(nextConfig, "recastCooldownMs")) {
      nextConfig.recastCooldownMs = Math.max(0, Number(nextConfig.recastCooldownMs) || 0);
    }

    Object.assign(config, nextConfig);
    config.tickMs = 250;
    persistConfig();
    bot.log("auto magic shield config updated", { ...config });
    return { ...config };
  }

  if (config.enabled) {
    start();
  }

  bot.magicShield = {
    start,
    stop,
    status,
    updateConfig,
    isMagicShieldActive,
    canCastMagicShield,
    tryCastMagicShield,
    config,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installAutoAttackModule = function installAutoAttackModule(bot) {
  const configStorageKey = "minibiaCopilot.attack.config";
  const state = {
    running: false,
    timerId: null,
    lastTargetHotkeyAt: 0,
    lastRuneHotkeyAt: 0,
    engagedTargetId: null,
    combatStartedAt: 0,
    lastChaseAt: 0,
    lastChaseDestinationKey: null,
    lastFollowTargetId: null,
    lastFollowDistance: Number.POSITIVE_INFINITY,
    lastFollowProgressAt: 0,
    lastFollowStallAt: 0,
    skippedTargetIds: new Map(),
  };

  const storedConfig = bot.storage.get(configStorageKey, {}) || {};
  const config = Object.assign(
    {
      tickMs: 500,
      targetHotbarSlot: 3,
      runeHotbarSlot: null,
      targetCooldownMs: 1200,
      runeCooldownMs: 1200,
      maxTargetDistance: 5,
      meleeMode: true,
      enabled: false,
    },
    storedConfig
  );
  if (config.targetHotbarSlot == null && storedConfig.hotbarSlot != null) {
    config.targetHotbarSlot = storedConfig.hotbarSlot;
  }

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function normalizeHotbarSlot(slot) {
    const value = Number(slot);
    if (!Number.isFinite(value)) {
      return null;
    }

    const normalized = Math.trunc(value);
    if (normalized < 1 || normalized > 12) {
      return null;
    }

    return normalized;
  }

  function getNearbyMonsters() {
    return bot.xray?.getVisibleMonsters?.({ sameFloorOnly: true }) || [];
  }

  function normalizePosition(value) {
    if (!value) {
      return null;
    }

    const x = Number(value.x);
    const y = Number(value.y);
    const z = Number(value.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return null;
    }

    return {
      x: Math.trunc(x),
      y: Math.trunc(y),
      z: Math.trunc(z),
    };
  }

  function getPositionKey(position) {
    return position ? `${position.x},${position.y},${position.z}` : null;
  }

  function isAdjacentTile(from, to) {
    if (!from || !to || Number(from.z) !== Number(to.z)) {
      return false;
    }

    const dx = Math.abs(Number(from.x) - Number(to.x));
    const dy = Math.abs(Number(from.y) - Number(to.y));
    return (dx !== 0 || dy !== 0) && dx <= 1 && dy <= 1;
  }

  function getTileDistance(from, to) {
    if (!from || !to || Number(from.z) !== Number(to.z)) {
      return Number.POSITIVE_INFINITY;
    }

    return Math.max(
      Math.abs(Number(from.x) - Number(to.x)),
      Math.abs(Number(from.y) - Number(to.y))
    );
  }

  function isSameCreature(left, right) {
    if (!left || !right) {
      return false;
    }

    return left === right || left.id === right.id;
  }

  function findNearbyMonster(creature) {
    if (!creature) {
      return null;
    }

    const nearbyMonsters = getNearbyMonsters();
    return nearbyMonsters.find((monster) => isSameCreature(monster, creature)) || null;
  }

  function findNearbyMonsterById(id) {
    if (id == null) {
      return null;
    }

    return getNearbyMonsters().find((monster) => monster?.id === id) || null;
  }

  function getCurrentTarget() {
    return window.gameClient?.player?.__target || null;
  }

  function getCurrentFollowTarget() {
    return window.gameClient?.player?.__followTarget || null;
  }

  function pruneSkippedTargets(now = Date.now()) {
    for (const [id, expiresAt] of state.skippedTargetIds.entries()) {
      if (expiresAt <= now) {
        state.skippedTargetIds.delete(id);
      }
    }
  }

  function resetFollowProgress() {
    state.lastFollowTargetId = null;
    state.lastFollowDistance = Number.POSITIVE_INFINITY;
    state.lastFollowProgressAt = 0;
    state.lastFollowStallAt = 0;
  }

  function clearEngagedTarget() {
    state.engagedTargetId = null;
    state.combatStartedAt = 0;
    state.lastChaseDestinationKey = null;
    resetFollowProgress();
  }

  function clearCurrentFollowTarget() {
    if (!window.gameClient?.player || typeof window.gameClient.send !== "function") {
      return false;
    }

    if (typeof FollowPacket !== "function") {
      return false;
    }

    if (!getCurrentFollowTarget()) {
      return false;
    }

    window.gameClient.player.setFollowTarget(null);
    window.gameClient.send(new FollowPacket(0));
    return true;
  }

  function clearCurrentTarget() {
    if (!window.gameClient?.player || typeof window.gameClient.send !== "function") {
      return false;
    }

    if (typeof TargetPacket !== "function") {
      return false;
    }

    if (!getCurrentTarget()) {
      return false;
    }

    window.gameClient.player.setTarget(null);
    window.gameClient.send(new TargetPacket(0));
    return true;
  }

  function markCombatActive(now = Date.now()) {
    if (!state.combatStartedAt) {
      state.combatStartedAt = now;
    }
  }

  function getCombatTargetCount() {
    return getEngagedTarget() ? 1 : 0;
  }

  function isCombatActive() {
    if (!config.enabled || !state.running) {
      return false;
    }

    return !!getEngagedTarget();
  }

  function syncCombatState(now = Date.now()) {
    if (isCombatActive()) {
      markCombatActive(now);
      return true;
    }

    state.combatStartedAt = 0;
    return false;
  }

  function getEngagedTarget() {
    const currentTarget = getCurrentTarget();
    if (currentTarget) {
      state.engagedTargetId = currentTarget.id;
      return currentTarget;
    }

    if (state.engagedTargetId == null) {
      return null;
    }

    const followTarget = getCurrentFollowTarget();
    if (followTarget && followTarget.id === state.engagedTargetId) {
      return findNearbyMonster(followTarget) || followTarget;
    }

    const nearbyTarget = findNearbyMonsterById(state.engagedTargetId);
    if (nearbyTarget) {
      return nearbyTarget;
    }

    clearEngagedTarget();
    return null;
  }

  function setCurrentTarget(target) {
    if (!target || !window.gameClient?.player || typeof window.gameClient.send !== "function") {
      return false;
    }

    if (typeof TargetPacket !== "function") {
      return false;
    }

    window.gameClient.player.setTarget(target);
    window.gameClient.send(new TargetPacket(target.id));
    state.engagedTargetId = target.id;
    return true;
  }

  function setCurrentFollowTarget(target) {
    if (!target || !window.gameClient?.player || typeof window.gameClient.send !== "function") {
      return false;
    }

    if (typeof FollowPacket !== "function") {
      return false;
    }

    if (isSameCreature(getCurrentFollowTarget(), target)) {
      return true;
    }

    window.gameClient.player.setFollowTarget(target);
    window.gameClient.send(new FollowPacket(target.id));
    return true;
  }

  function skipTarget(target, reason, now = Date.now(), skipMs = 4000) {
    if (!target?.id) {
      return false;
    }

    const until = now + Math.max(500, Number(skipMs) || 0);
    state.skippedTargetIds.set(target.id, until);

    const clearedTarget = isSameCreature(getCurrentTarget(), target) ? clearCurrentTarget() : false;
    const clearedFollow = isSameCreature(getCurrentFollowTarget(), target) ? clearCurrentFollowTarget() : false;

    if (state.engagedTargetId === target.id) {
      clearEngagedTarget();
    } else if (state.lastFollowTargetId === target.id) {
      resetFollowProgress();
    }

    bot.log("skipping auto attack target", {
      id: target.id,
      name: target.name || "Mob",
      reason,
      skippedForMs: Math.max(500, Number(skipMs) || 0),
      clearedTarget,
      clearedFollow,
    });
    return true;
  }

  function isTargetSkipped(target, now = Date.now()) {
    pruneSkippedTargets(now);
    return !!target?.id && (state.skippedTargetIds.get(target.id) || 0) > now;
  }

  function getMonsterCandidates(now = Date.now()) {
    pruneSkippedTargets(now);

    const playerPosition = normalizePosition(bot.getPlayerPosition());
    return getNearbyMonsters()
      .filter((monster) => !isTargetSkipped(monster, now))
      .sort((left, right) => {
        const leftDistance = getTileDistance(playerPosition, normalizePosition(left?.getPosition?.() || left?.__position));
        const rightDistance = getTileDistance(playerPosition, normalizePosition(right?.getPosition?.() || right?.__position));
        return leftDistance - rightDistance || Number(left?.id || 0) - Number(right?.id || 0);
      });
  }

  function shouldGiveUpTarget(target) {
    const maxTargetDistance = Math.max(1, Number(config.maxTargetDistance) || 5);
    const playerPosition = normalizePosition(bot.getPlayerPosition());
    const targetPosition = normalizePosition(target?.getPosition?.() || target?.__position);
    if (!playerPosition || !targetPosition) {
      return false;
    }

    return getTileDistance(playerPosition, targetPosition) > maxTargetDistance;
  }

  function resetTargetIfTooFar() {
    const currentTarget = getCurrentTarget();
    if (currentTarget && shouldGiveUpTarget(currentTarget)) {
      skipTarget(currentTarget, "target too far", Date.now(), 2500);
      bot.log("gave up distant auto attack target", {
        id: currentTarget.id,
        name: currentTarget.name || "Mob",
        position: normalizePosition(currentTarget.getPosition?.() || currentTarget.__position),
        maxTargetDistance: Math.max(1, Number(config.maxTargetDistance) || 5),
      });
      return true;
    }

    const engagedTarget = getEngagedTarget();
    if (engagedTarget && shouldGiveUpTarget(engagedTarget)) {
      skipTarget(engagedTarget, "engaged target too far", Date.now(), 2500);
      bot.log("gave up distant auto attack target", {
        id: engagedTarget.id,
        name: engagedTarget.name || "Mob",
        position: normalizePosition(engagedTarget.getPosition?.() || engagedTarget.__position),
        maxTargetDistance: Math.max(1, Number(config.maxTargetDistance) || 5),
      });
      return true;
    }

    return false;
  }

  function getTileFromPosition(position) {
    if (!position || typeof Position !== "function") {
      return null;
    }

    return window.gameClient?.world?.getTileFromWorldPosition?.(
      new Position(position.x, position.y, position.z)
    ) || null;
  }

  function findReachableAdjacentPosition(targetPosition, playerPosition) {
    if (!targetPosition || !playerPosition) {
      return null;
    }

    const offsets = [
      { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
      { x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 },
    ];

    offsets.sort((a, b) => {
      const da = Math.abs(targetPosition.x + a.x - playerPosition.x) +
        Math.abs(targetPosition.y + a.y - playerPosition.y);
      const db = Math.abs(targetPosition.x + b.x - playerPosition.x) +
        Math.abs(targetPosition.y + b.y - playerPosition.y);
      return da - db;
    });

    const pathfinder = window.gameClient?.world?.pathfinder;
    const startTile = getTileFromPosition(playerPosition);
    if (!pathfinder || !startTile || typeof pathfinder.search !== "function") {
      return null;
    }

    for (const offset of offsets) {
      const candidatePosition = {
        x: targetPosition.x + offset.x,
        y: targetPosition.y + offset.y,
        z: targetPosition.z,
      };
      const tile = getTileFromPosition(candidatePosition);
      if (!tile?.isWalkable?.()) {
        continue;
      }

      if (candidatePosition.x === playerPosition.x && candidatePosition.y === playerPosition.y) {
        return candidatePosition;
      }

      try {
        const path = pathfinder.search(startTile, tile);
        if (Array.isArray(path) && path.length > 0) {
          return candidatePosition;
        }
      } catch (error) {
        bot.log("auto attack reachability check failed", {
          ...candidatePosition,
          error: error?.message || error,
        });
        return null;
      }
    }

    return null;
  }

  function syncMeleeChase(now = Date.now()) {
    if (!config.meleeMode) {
      return false;
    }

    const target = getEngagedTarget();
    if (!target) {
      clearEngagedTarget();
      return false;
    }

    const playerPosition = normalizePosition(bot.getPlayerPosition());
    const targetPosition = normalizePosition(target.getPosition?.() || target.__position);
    if (!playerPosition || !targetPosition || playerPosition.z !== targetPosition.z) {
      bot.log("auto attack chase target on different floor", {
        targetId: target.id,
        targetName: target.name || "Mob",
        playerZ: playerPosition?.z,
        targetZ: targetPosition?.z,
      });
      return false;
    }

    if (!findNearbyMonster(target)) {
      bot.log("auto attack chase target no longer nearby", {
        targetId: target.id,
        targetName: target.name || "Mob",
      });
      clearCurrentFollowTarget();
      clearEngagedTarget();
      return false;
    }

    const giveUpDelayMs = Math.max(5000, (Number(config.tickMs) || 0) * 10);

    if (isAdjacentTile(playerPosition, targetPosition)) {
      state.lastChaseDestinationKey = null;
      clearCurrentFollowTarget();
      resetFollowProgress();
      return false;
    }

    const adjacentPosition = findReachableAdjacentPosition(targetPosition, playerPosition);
    if (!adjacentPosition) {
      if (!state.lastFollowStallAt) {
        state.lastFollowStallAt = now;
        bot.log("auto attack chase no adjacent tile", {
          targetId: target.id,
          targetName: target.name || "Mob",
          targetPos: targetPosition,
          playerPos: playerPosition,
        });
        return false;
      }

      if (now - state.lastFollowStallAt > giveUpDelayMs) {
        return skipTarget(target, "no reachable adjacent tile", now);
      }

      return false;
    }

    const currentDistance = getTileDistance(playerPosition, targetPosition);
    if (state.lastFollowTargetId !== target.id) {
      state.lastFollowTargetId = target.id;
      state.lastFollowDistance = currentDistance;
      state.lastFollowProgressAt = now;
      state.lastFollowStallAt = 0;
    } else if (currentDistance < state.lastFollowDistance) {
      state.lastFollowDistance = currentDistance;
      state.lastFollowProgressAt = now;
      state.lastFollowStallAt = 0;
    }

    const followed = setCurrentFollowTarget(target);
    if (followed) {
      state.lastChaseAt = now;
      state.lastChaseDestinationKey = getPositionKey(adjacentPosition);
      bot.log("following auto attack target", {
        id: target.id,
        name: target.name || "Mob",
        followTargetId: target.id,
        distance: currentDistance,
      });
    }

    if (state.lastFollowDistance <= currentDistance) {
      if (!state.lastFollowStallAt) {
        state.lastFollowStallAt = now;
      } else if (now - state.lastFollowStallAt > giveUpDelayMs) {
        return skipTarget(target, "follow made no progress", now);
      }
    }

    return followed;
  }

  function canAttack(now = Date.now()) {
    const slot = normalizeHotbarSlot(config.targetHotbarSlot);
    if (!slot) {
      return false;
    }

    if (now - state.lastTargetHotkeyAt < Math.max(0, Number(config.targetCooldownMs) || 0)) {
      return false;
    }

    if (config.meleeMode) {
      return getMonsterCandidates(now).length > 0 && !getCurrentTarget();
    }

    return getNearbyMonsters().length > 0;
  }

  function triggerAttack(now = Date.now()) {
    if (!canAttack(now)) {
      return false;
    }

    const engagedTarget = getEngagedTarget();
    const preferredTarget = engagedTarget && !isTargetSkipped(engagedTarget, now)
      ? engagedTarget
      : (getMonsterCandidates(now)[0] || null);
    if (preferredTarget && setCurrentTarget(preferredTarget)) {
      state.lastTargetHotkeyAt = now;
      markCombatActive(now);
      bot.log("selected auto attack target", {
        id: preferredTarget.id,
        name: preferredTarget.name || "Mob",
        reason: isSameCreature(preferredTarget, engagedTarget) ? "engaged target" : "nearest candidate",
      });
      return true;
    }

    if (config.meleeMode) {
      return false;
    }

    const slot = normalizeHotbarSlot(config.targetHotbarSlot);
    const clicked = bot.clickHotbar(slot - 1);
    if (clicked) {
      const monsters = getNearbyMonsters();
      state.lastTargetHotkeyAt = now;
      markCombatActive(now);
      bot.log("used auto attack target hotkey", {
        slot,
        nearbyMonsters: monsters.map((creature) => creature.name || "Mob"),
      });
    }

    return clicked;
  }

  function canUseRune(now = Date.now()) {
    const slot = normalizeHotbarSlot(config.runeHotbarSlot);
    if (!slot || !getCurrentTarget()) {
      return false;
    }

    if (now - state.lastRuneHotkeyAt < Math.max(0, Number(config.runeCooldownMs) || 0)) {
      return false;
    }

    return true;
  }

  function triggerRune(now = Date.now()) {
    if (!canUseRune(now)) {
      return false;
    }

    const slot = normalizeHotbarSlot(config.runeHotbarSlot);
    const clicked = bot.clickHotbar(slot - 1);
    if (clicked) {
      state.lastRuneHotkeyAt = now;
      markCombatActive(now);
      bot.log("used auto attack rune hotkey", {
        slot,
        target: getCurrentTarget()?.name || "Mob",
      });
    }

    return clicked;
  }

  function tryAttack() {
    if (!config.enabled) {
      return false;
    }

    const now = Date.now();
    const playerPos = normalizePosition(bot.getPlayerPosition());

    if (resetTargetIfTooFar()) {
      bot.log("auto attack no valid targets near enough");
      return true;
    }

    syncCombatState(now);

    if (config.meleeMode) {
      const chased = syncMeleeChase(now);
      if (getCurrentTarget()) {
        return false;
      }

      if (chased) {
        return triggerAttack(now) || true;
      }

      bot.log("auto attack melee no target", { position: playerPos });
    }

    if (getCurrentTarget()) {
      return triggerRune(now);
    }

    const nearbyCount = getNearbyMonsters().length;
    const attacked = triggerAttack(now);
    bot.log("auto attack trigger", {
      attacked,
      nearbyMonsters: nearbyCount,
      hasCurrentTarget: !!getCurrentTarget(),
      position: playerPos,
    });
    return attacked;
  }

  function scheduleNextTick() {
    if (!state.running) return;

    state.timerId = window.setTimeout(() => {
      tick();
    }, config.tickMs);
  }

  function tick() {
    if (!state.running) return;

    try {
      tryAttack();
    } catch (error) {
      const playerPos = normalizePosition(bot.getPlayerPosition());
      const combatStatus = bot.attack?.status?.() || {};
      bot.log("auto attack tick failed", {
        position: playerPos,
        error: error?.message || error,
        combatDurationMs: combatStatus.combatDurationMs,
        targetCount: combatStatus.targetCount,
        meleeMode: config.meleeMode,
      });
    } finally {
      scheduleNextTick();
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    persistConfig();

    if (state.running) {
      bot.log("auto attack already running");
      return false;
    }

    state.running = true;
    bot.log("auto attack started", { ...config });
    tick();
    return true;
  }

  function stop(options = {}) {
    const shouldPersistEnabled = options.persistEnabled !== false;
    state.running = false;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    if (shouldPersistEnabled) {
      config.enabled = false;
      persistConfig();
    }

    clearEngagedTarget();
    state.lastChaseAt = 0;
    clearCurrentFollowTarget();
    state.skippedTargetIds.clear();

    bot.log("auto attack stopped");
    return true;
  }

  function status() {
    const combatActive = syncCombatState(Date.now());
    return {
      running: state.running,
      config: { ...config },
      lastTargetHotkeyAt: state.lastTargetHotkeyAt,
      lastRuneHotkeyAt: state.lastRuneHotkeyAt,
      engagedTargetId: state.engagedTargetId,
      combatActive,
      combatStartedAt: state.combatStartedAt || 0,
      combatDurationMs: state.combatStartedAt ? Math.max(0, Date.now() - state.combatStartedAt) : 0,
      targetCount: getCombatTargetCount(),
      lastChaseAt: state.lastChaseAt,
      currentTarget: getCurrentTarget()
        ? {
            id: getCurrentTarget().id,
            name: getCurrentTarget().name,
            type: getCurrentTarget().type,
            position: getCurrentTarget().__position || null,
          }
        : null,
      nearbyMonsters: getNearbyMonsters().map((creature) => ({
        id: creature.id,
        name: creature.name,
        type: creature.type,
        position: creature.__position || null,
      })),
    };
  }

  function updateConfig(nextConfig = {}) {
    if (Object.prototype.hasOwnProperty.call(nextConfig, "targetHotbarSlot")) {
      nextConfig.targetHotbarSlot = normalizeHotbarSlot(nextConfig.targetHotbarSlot) ?? config.targetHotbarSlot;
    }

    if (Object.prototype.hasOwnProperty.call(nextConfig, "runeHotbarSlot")) {
      nextConfig.runeHotbarSlot = normalizeHotbarSlot(nextConfig.runeHotbarSlot);
    }

    if (Object.prototype.hasOwnProperty.call(nextConfig, "maxTargetDistance")) {
      nextConfig.maxTargetDistance = Math.max(1, Math.trunc(Number(nextConfig.maxTargetDistance) || config.maxTargetDistance || 8));
    }

    Object.assign(config, nextConfig);
    persistConfig();
    bot.log("auto attack config updated", { ...config });
    return { ...config };
  }

  if (config.enabled) {
    start();
  }

  bot.addCleanup(() => {
    stop({ persistEnabled: false });
  });

  bot.attack = {
    start,
    stop,
    status,
    updateConfig,
    tryAttack,
    canAttack,
    triggerAttack,
    canUseRune,
    triggerRune,
    getNearbyMonsters,
    getCurrentTarget,
    getCurrentFollowTarget,
    isCombatActive,
    syncMeleeChase,
    normalizeHotbarSlot,
    config,
  };
};

window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installCaveModule = function installCaveModule(bot) {
  const configStorageKey = "minibiaCopilot.cave.config";
  const routeStorageKey = "minibiaCopilot.cave.route";
  const transitionStorageKey = "minibiaCopilot.cave.transitions";
  const presetStorageKey = "minibiaCopilot.cave.presets";
  const defaultPresetName = "Default";
  const minimapOverlayRootId = "minibia-copilot-cave-minimap-overlay";
  const minimapOverlayStyleId = "minibia-copilot-cave-minimap-overlay-style";
  const ladderItemIds = new Set([1948, 1968]);
  const ropeNamePattern = /\brope\b/i;
  const shovelNamePattern = /\bshovel\b/i;
  const shovelTargetNamePatterns = [
    /\bstone pile\b/i,
    /\bloose stone pile\b/i,
    /\bgravel pile\b/i,
    /\bdirt pile\b/i,
  ];
  const validWaypointActions = new Set([
    "node",
    "stand",
    "walk",
    "rope",
    "ladder",
    "shovel",
    "use",
    "label",
  ]);
  const defaultWaypointAction = "node";
  const WAYPOINT_ICON_STYLES = {
    node:   { fill: "#2bd1c4", stroke: "#083f49", shape: "circle",  letter: null,  textColor: "#ffffff" },
    stand:  { fill: "#84e08a", stroke: "#0c3a0f", shape: "square",  letter: null,  textColor: "#ffffff" },
    walk:   { fill: "#9fb3c8", stroke: "#1a2a38", shape: "circle",  letter: null,  textColor: "#ffffff" },
    rope:   { fill: "#c98b4b", stroke: "#3a230a", shape: "circle",  letter: "R",   textColor: "#ffffff" },
    ladder: { fill: "#f3c75a", stroke: "#5a3d0a", shape: "circle",  letter: "L",   textColor: "#1a1306" },
    shovel: { fill: "#8a5a2b", stroke: "#241405", shape: "circle",  letter: "S",   textColor: "#ffffff" },
    use:    { fill: "#b58cf2", stroke: "#2f1c5a", shape: "diamond", letter: "U",   textColor: "#ffffff" },
    label:  { fill: "#d6d6d6", stroke: "#2a2a2a", shape: "diamond", letter: "*",   textColor: "#1a1a1a" },
  };
  const state = {
    running: false,
    userPaused: false,
    timerId: null,
    observerTimerId: null,
    currentIndex: 0,
    direction: 1,
    lastPathAt: 0,
    lastPositionKey: null,
    lastProgressAt: 0,
    lastStairsUseAt: 0,
    lastObservedPosition: null,
    pendingTransitionSource: null,
    pausedForCombat: false,
  };
  const minimapOverlayState = {
    timerId: null,
  };

  const storedCaveConfig = bot.storage.get(configStorageKey, {}) || {};
  if (storedCaveConfig.idleSnapMs === 10000) delete storedCaveConfig.idleSnapMs;
  if (storedCaveConfig.idleSnapMs === 3000) delete storedCaveConfig.idleSnapMs;
  if (storedCaveConfig.tickMs === 500 || storedCaveConfig.tickMs === 250 || storedCaveConfig.tickMs === 150) {
    delete storedCaveConfig.tickMs;
  }
  if (storedCaveConfig.repathMs === 1500 || storedCaveConfig.repathMs === 600 || storedCaveConfig.repathMs === 400) {
    delete storedCaveConfig.repathMs;
  }
  if (storedCaveConfig.monsterPauseRange === 9) delete storedCaveConfig.monsterPauseRange;
  const config = Object.assign(
    {
      tickMs: 500,
      repathMs: 2000,
      waypointTolerance: 0,
      idleSnapMs: 5000,
      monsterPauseRange: 7,
      combatStallMs: 10000,
      enabled: false,
      activePresetName: defaultPresetName,
    },
    storedCaveConfig
  );

  function normalizePresetName(value) {
    const normalized = String(value || "").trim().replace(/\s+/g, " ");
    return normalized || null;
  }

  function cloneValue(value) {
    return value ? JSON.parse(JSON.stringify(value)) : null;
  }

  function normalizePreset(value) {
    if (!value) {
      return null;
    }

    const name = normalizePresetName(value.name);
    if (!name) {
      return null;
    }

    return {
      name,
      route: normalizeRoute(value.route),
      transitions: normalizeTransitions(value.transitions),
    };
  }

  function normalizePresets(value) {
    const entries = Array.isArray(value) ? value : [];
    const deduped = new Map();

    entries.map(normalizePreset).filter(Boolean).forEach((preset) => {
      deduped.set(preset.name.toLowerCase(), preset);
    });

    return Array.from(deduped.values());
  }

  let route = normalizeRoute(bot.storage.get(routeStorageKey, []));
  let transitions = normalizeTransitions(bot.storage.get(transitionStorageKey, []));
  let presets = normalizePresets(bot.storage.get(presetStorageKey, []));

  if (!presets.length && (route.length || transitions.length)) {
    presets = [{
      name: defaultPresetName,
      route: route.map((waypoint) => cloneValue(waypoint)),
      transitions: transitions.map((transition) => cloneValue(transition)),
    }];
  }

  function getPresetNames() {
    return presets.map((preset) => preset.name);
  }

  function getPresetByName(name) {
    const normalizedName = normalizePresetName(name);
    if (!normalizedName) {
      return null;
    }

    return presets.find((preset) => preset.name.toLowerCase() === normalizedName.toLowerCase()) || null;
  }

  function getActivePresetName() {
    const configuredName = normalizePresetName(config.activePresetName);
    if (configuredName && getPresetByName(configuredName)) {
      return getPresetByName(configuredName).name;
    }

    if (presets.length) {
      return presets[0].name;
    }

    return configuredName || defaultPresetName;
  }

  function persistPresets() {
    bot.storage.set(
      presetStorageKey,
      presets.map((preset) => ({
        name: preset.name,
        route: preset.route.map((waypoint) => ({ ...waypoint })),
        transitions: preset.transitions.map((transition) => cloneValue(transition)),
      }))
    );
  }

  function persistLegacyActivePreset() {
    bot.storage.set(routeStorageKey, route.map((waypoint) => ({ ...waypoint })));
    bot.storage.set(transitionStorageKey, transitions.map((transition) => cloneValue(transition)));
  }

  function setActivePresetName(name) {
    config.activePresetName = normalizePresetName(name) || defaultPresetName;
    persistConfig();
    return config.activePresetName;
  }

  function upsertPreset(name, nextRoute = route, nextTransitions = transitions) {
    const normalizedName = normalizePresetName(name);
    if (!normalizedName) {
      return null;
    }

    const preset = {
      name: normalizedName,
      route: normalizeRoute(nextRoute).map((waypoint) => cloneValue(waypoint)),
      transitions: normalizeTransitions(nextTransitions).map((transition) => cloneValue(transition)),
    };
    const existingIndex = presets.findIndex((entry) => entry.name.toLowerCase() === normalizedName.toLowerCase());

    if (existingIndex >= 0) {
      presets[existingIndex] = preset;
    } else {
      presets.push(preset);
    }

    persistPresets();
    return preset;
  }

  function persistActivePreset() {
    upsertPreset(getActivePresetName(), route, transitions);
    persistLegacyActivePreset();
  }

  function loadPresetState(name) {
    const preset = getPresetByName(name);
    if (!preset) {
      return null;
    }

    route = normalizeRoute(preset.route);
    transitions = normalizeTransitions(preset.transitions);
    state.currentIndex = 0;
    state.direction = 1;
    state.pendingTransitionSource = null;
    setActivePresetName(preset.name);
    persistLegacyActivePreset();
    return preset;
  }

  const initialActivePreset = getActivePresetName();
  if (loadPresetState(initialActivePreset)) {
    config.activePresetName = initialActivePreset;
  } else {
    setActivePresetName(initialActivePreset);
  }

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function persistRoute() {
    persistActivePreset();
  }

  function normalizePosition(value) {
    if (!value) {
      return null;
    }

    const x = Number(value.x);
    const y = Number(value.y);
    const z = Number(value.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return null;
    }

    return {
      x: Math.trunc(x),
      y: Math.trunc(y),
      z: Math.trunc(z),
    };
  }

  function normalizeWaypointAction(value) {
    const normalized = String(value || "").trim().toLowerCase();
    if (!normalized) return defaultWaypointAction;
    return validWaypointActions.has(normalized) ? normalized : defaultWaypointAction;
  }

  function normalizeWaypoint(waypoint) {
    const position = normalizePosition(waypoint);
    if (!position) return null;
    const action = normalizeWaypointAction(waypoint?.action);
    const labelText = String(waypoint?.label || "").trim();
    const result = { ...position, action };
    if (labelText) result.label = labelText;
    return result;
  }

  function normalizeRoute(value) {
    if (!Array.isArray(value)) {
      return [];
    }

    return value.map(normalizeWaypoint).filter(Boolean);
  }

  function normalizeTransition(transition) {
    if (!transition) {
      return null;
    }

    const from = normalizePosition(transition.from || transition);
    const to = normalizePosition(transition.to || {
      x: transition.targetX,
      y: transition.targetY,
      z: transition.targetZ,
    });

    if (!from || !to || from.z === to.z) {
      return null;
    }

    const count = Math.max(1, Math.trunc(Number(transition.count) || 1));
    const lastSeenAt = Math.max(0, Math.trunc(Number(transition.lastSeenAt) || Date.now()));

    return { from, to, count, lastSeenAt };
  }

  function normalizeTransitions(value) {
    if (!Array.isArray(value)) {
      return [];
    }

    const deduped = new Map();
    value.map(normalizeTransition).filter(Boolean).forEach((transition) => {
      deduped.set(getPositionKey(transition.from), transition);
    });
    return Array.from(deduped.values());
  }

  function getRoute() {
    return route.map((waypoint) => cloneValue(waypoint));
  }

  function getTransitions() {
    return transitions.map((transition) => cloneValue(transition));
  }

  function persistTransitions() {
    persistActivePreset();
  }

  function savePreset(name, options = {}) {
    const preset = upsertPreset(name, route, transitions);
    if (!preset) {
      bot.log("cave preset name is required");
      return null;
    }

    if (options.activate !== false) {
      setActivePresetName(preset.name);
      persistLegacyActivePreset();
    }

    bot.log("cave preset saved", {
      name: preset.name,
      waypoints: preset.route.length,
      transitions: preset.transitions.length,
    });
    return {
      name: preset.name,
      route: preset.route.map((waypoint) => cloneValue(waypoint)),
      transitions: preset.transitions.map((transition) => cloneValue(transition)),
    };
  }

  function createPreset(name) {
    const normalizedName = normalizePresetName(name);
    if (!normalizedName) {
      bot.log("cave preset name is required");
      return null;
    }

    if (getPresetByName(normalizedName)) {
      bot.log("cave preset already exists", { name: normalizedName });
      return null;
    }

    if (state.running) {
      stop();
    }

    const preset = upsertPreset(normalizedName, [], []);
    if (!preset) {
      return null;
    }

    loadPresetState(preset.name);
    bot.log("cave preset created", { name: preset.name });
    return {
      name: preset.name,
      route: [],
      transitions: [],
    };
  }

  function loadPreset(name) {
    const preset = getPresetByName(name);
    if (!preset) {
      bot.log("cave preset not found", { name });
      return null;
    }

    if (state.running) {
      stop();
    }

    loadPresetState(preset.name);
    bot.log("cave preset loaded", {
      name: preset.name,
      waypoints: route.length,
      transitions: transitions.length,
    });
    return {
      name: preset.name,
      route: getRoute(),
      transitions: getTransitions(),
    };
  }

  function deletePreset(name) {
    const preset = getPresetByName(name);
    if (!preset) {
      bot.log("cave preset not found", { name });
      return false;
    }

    presets = presets.filter((entry) => entry.name.toLowerCase() !== preset.name.toLowerCase());
    persistPresets();

    if (preset.name.toLowerCase() === getActivePresetName().toLowerCase()) {
      const fallbackPreset = presets[0] || null;
      if (state.running) {
        stop();
      }

      if (fallbackPreset) {
        loadPresetState(fallbackPreset.name);
      } else {
        route = [];
        transitions = [];
        state.currentIndex = 0;
        state.direction = 1;
        state.pendingTransitionSource = null;
        setActivePresetName(defaultPresetName);
        persistLegacyActivePreset();
      }
    }

    bot.log("cave preset deleted", { name: preset.name });
    return true;
  }

  function getCurrentWaypoint() {
    if (!route.length) {
      return null;
    }

    if (state.currentIndex < 0 || state.currentIndex >= route.length) {
      state.currentIndex = 0;
    }

    return route[state.currentIndex] || null;
  }

  function getPositionKey(position) {
    return position ? `${position.x},${position.y},${position.z}` : null;
  }

  function getDistance(from, to) {
    if (!from || !to || Number(from.z) !== Number(to.z)) {
      return Number.POSITIVE_INFINITY;
    }

    return Math.abs(Number(from.x) - Number(to.x)) + Math.abs(Number(from.y) - Number(to.y));
  }

  function isBesideOrSameTile(from, to) {
    if (!from || !to || Number(from.z) !== Number(to.z)) {
      return false;
    }

    return Math.abs(Number(from.x) - Number(to.x)) <= 1 &&
      Math.abs(Number(from.y) - Number(to.y)) <= 1;
  }

  function isAdjacentTile(from, to) {
    if (!from || !to || Number(from.z) !== Number(to.z)) {
      return false;
    }

    const dx = Math.abs(Number(from.x) - Number(to.x));
    const dy = Math.abs(Number(from.y) - Number(to.y));
    return (dx !== 0 || dy !== 0) && dx <= 1 && dy <= 1;
  }

  function getDistanceToWaypoint(position, waypoint) {
    if (!position || !waypoint) {
      return null;
    }

    return getDistance(position, waypoint);
  }

  function isSameTile(a, b) {
    if (!a || !b) {
      return false;
    }

    return Number(a.x) === Number(b.x) &&
      Number(a.y) === Number(b.y) &&
      Number(a.z) === Number(b.z);
  }

  function findClosestWaypointIndex(position) {
    if (!position || !route.length) {
      return 0;
    }

    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;

    route.forEach((waypoint, index) => {
      const distance = getDistanceToWaypoint(position, waypoint);
      if (!Number.isFinite(distance)) {
        return;
      }

      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });

    return bestIndex;
  }

  function getTileAt(position) {
    if (!position) {
      return null;
    }

    return window.gameClient?.world?.getTileFromWorldPosition?.(
      new Position(position.x, position.y, position.z)
    ) || null;
  }

  function getTilePosition(tile) {
    return normalizePosition(tile?.__position);
  }

  function getThingDefinition(itemId) {
    if (!itemId) {
      return null;
    }

    return (
      window.gameClient?.itemDefinitionsByCid?.[itemId] ||
      window.gameClient?.itemDefinitionsBySid?.[itemId] ||
      window.gameClient?.itemDefinitions?.[itemId] ||
      null
    );
  }

  function getThingName(thing) {
    const definition = getThingDefinition(thing?.id);
    return String(definition?.properties?.name || thing?.name || "").trim().toLowerCase();
  }

  function isLadderThing(thing) {
    if (!thing?.id) {
      return false;
    }

    if (ladderItemIds.has(Number(thing.id))) {
      return true;
    }

    return getThingName(thing).includes("ladder");
  }

  function isFloorChangeThing(thing) {
    const definition = getThingDefinition(thing?.id);
    return !!definition?.properties?.floorchange || isLadderThing(thing);
  }

  function isFloorChangeTile(tile) {
    const tilePosition = getTilePosition(tile);
    if (!tilePosition) {
      return false;
    }

    if (isFloorChangeThing(tile)) {
      return true;
    }

    return Array.isArray(tile.items) && tile.items.some((item) => isFloorChangeThing(item));
  }

  function getTileThings(tile) {
    if (!tile) {
      return [];
    }

    const things = [];
    if (tile.id) {
      things.push(tile);
    }
    if (Array.isArray(tile.items)) {
      tile.items.forEach((item) => {
        if (item) {
          things.push(item);
        }
      });
    }
    return things;
  }

  function tileHasNamedThing(tile, needle) {
    const value = String(needle || "").trim().toLowerCase();
    if (!value) {
      return false;
    }

    return getTileThings(tile).some((thing) => getThingName(thing).includes(value));
  }

  function isLadderTile(tile) {
    return getTileThings(tile).some((thing) => isLadderThing(thing));
  }

  function isStairsTile(tile) {
    return tileHasNamedThing(tile, "stairs");
  }

  function isHoleTile(tile) {
    return tileHasNamedThing(tile, "hole");
  }

  function isRopeSpotTile(tile) {
    return tileHasNamedThing(tile, "rope spot");
  }

  function isRopeTargetTile(tile) {
    return isHoleTile(tile) || isRopeSpotTile(tile);
  }

  function isShovelTargetThing(thing) {
    const name = getThingName(thing);
    if (!name) {
      return false;
    }

    return shovelTargetNamePatterns.some((pattern) => pattern.test(name));
  }

  function isShovelTargetTile(tile) {
    return getTileThings(tile).some((thing) => isShovelTargetThing(thing));
  }

  function isTransitionCandidateTile(tile, waypoint, position) {
    if (!tile) {
      return false;
    }

    if (isFloorChangeTile(tile)) {
      return true;
    }

    const hasWaypointDelta =
      waypoint &&
      position &&
      Number.isFinite(waypoint.z) &&
      Number.isFinite(position.z);

    if (!hasWaypointDelta) {
      return false;
    }

    if (waypoint.z > position.z) {
      return isShovelTargetTile(tile);
    }

    if (waypoint.z < position.z) {
      return isRopeTargetTile(tile);
    }

    return false;
  }

  function getFloorChangeTileBias(tile, position, waypoint) {
    if (!tile || !position || !waypoint || position.z === waypoint.z) {
      return 0;
    }

    const goingDown = waypoint.z > position.z;
    const goingUp = waypoint.z < position.z;

    if (goingDown) {
      if (isLadderTile(tile)) return -30;
      if (isHoleTile(tile)) return -20;
      if (isStairsTile(tile)) return 25;
    }

    if (goingUp) {
      if (isStairsTile(tile)) return -20;
      if (isHoleTile(tile)) return 20;
    }

    return 0;
  }

  function getLoadedTiles() {
    const chunks = window.gameClient?.world?.chunks || [];
    const tiles = [];

    for (const chunk of chunks) {
      if (!chunk?.tiles) continue;

      for (const tile of chunk.tiles) {
        if (tile?.__position) {
          tiles.push(tile);
        }
      }
    }

    return tiles;
  }

  function ensureMinimapOverlayStyle() {
    if (document.getElementById(minimapOverlayStyleId)) {
      return;
    }

    const style = document.createElement("style");
    style.id = minimapOverlayStyleId;
    style.textContent = `
      #${minimapOverlayRootId} {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 999997;
      }

      #${minimapOverlayRootId} canvas {
        position: fixed;
        pointer-events: none;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureMinimapOverlayRoot() {
    let root = document.getElementById(minimapOverlayRootId);
    if (root) {
      return root;
    }

    root = document.createElement("div");
    root.id = minimapOverlayRootId;
    root.innerHTML = '<canvas></canvas>';
    document.body.appendChild(root);
    return root;
  }

  function destroyMinimapOverlayElements() {
    document.getElementById(minimapOverlayRootId)?.remove();
    document.getElementById(minimapOverlayStyleId)?.remove();
  }

  function getMinimapCanvas() {
    return window.gameClient?.renderer?.minimap?.minimap?.canvas || document.getElementById("minimap") || null;
  }

  function getMinimapViewport() {
    const canvas = getMinimapCanvas();
    if (!(canvas instanceof HTMLCanvasElement)) {
      return null;
    }

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }

    return { canvas, rect };
  }

  function getWaypointCanvasPoint(waypoint, viewport, playerPosition, minimap) {
    if (!waypoint || !viewport || !playerPosition || !minimap) {
      return null;
    }

    if (waypoint.z !== minimap.__renderLayer) {
      return null;
    }

    const zoomScale = 1 << (Number(minimap.__zoomLevel) || 0);
    const center = minimap.center || { x: 0, y: 0 };
    const internalWidth = Number(viewport.canvas.width) || 160;
    const internalHeight = Number(viewport.canvas.height) || 160;
    const internalX = (internalWidth / 2) + (waypoint.x - playerPosition.x - Number(center.x || 0)) * zoomScale;
    const internalY = (internalHeight / 2) + (waypoint.y - playerPosition.y - Number(center.y || 0)) * zoomScale;

    return {
      x: internalX * (viewport.rect.width / internalWidth),
      y: internalY * (viewport.rect.height / internalHeight),
    };
  }

  function renderMinimapOverlay() {
    const viewport = getMinimapViewport();
    const minimap = window.gameClient?.renderer?.minimap;
    const playerPosition = normalizePosition(bot.getPlayerPosition());
    const root = ensureMinimapOverlayRoot();
    const canvas = root.querySelector("canvas");

    if (!(canvas instanceof HTMLCanvasElement)) {
      return;
    }

    if (!viewport || !minimap || !playerPosition || !route.length) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    const rect = viewport.rect;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    canvas.style.left = `${Math.round(rect.left)}px`;
    canvas.style.top = `${Math.round(rect.top)}px`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);

    const visibleWaypoints = route
      .map((waypoint, index) => ({
        waypoint,
        index,
        point: getWaypointCanvasPoint(waypoint, viewport, playerPosition, minimap),
      }))
      .filter((entry) => entry.point);

    if (!visibleWaypoints.length) {
      return;
    }

    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";

    for (let index = 1; index < visibleWaypoints.length; index += 1) {
      const previous = visibleWaypoints[index - 1];
      const current = visibleWaypoints[index];
      if (current.index !== previous.index + 1) {
        continue;
      }

      context.strokeStyle = "rgba(92, 228, 196, 0.7)";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(previous.point.x, previous.point.y);
      context.lineTo(current.point.x, current.point.y);
      context.stroke();
    }

    visibleWaypoints.forEach(({ waypoint, point, index }) => {
      const isCurrent = state.running && index === state.currentIndex;
      const action = waypoint?.action || defaultWaypointAction;
      const style = WAYPOINT_ICON_STYLES[action] || WAYPOINT_ICON_STYLES[defaultWaypointAction];
      const radius = isCurrent ? 8 : 6;

      context.fillStyle = isCurrent ? "#ffcf5a" : style.fill;
      context.strokeStyle = isCurrent ? "#6a2400" : style.stroke;
      context.lineWidth = 2;

      if (style.shape === "square") {
        const size = radius * 2;
        context.beginPath();
        context.rect(point.x - radius, point.y - radius, size, size);
        context.fill();
        context.stroke();
      } else if (style.shape === "diamond") {
        context.beginPath();
        context.moveTo(point.x, point.y - radius);
        context.lineTo(point.x + radius, point.y);
        context.lineTo(point.x, point.y + radius);
        context.lineTo(point.x - radius, point.y);
        context.closePath();
        context.fill();
        context.stroke();
      } else {
        context.beginPath();
        context.arc(point.x, point.y, radius, 0, Math.PI * 2);
        context.fill();
        context.stroke();
      }

      const label = style.letter || String(index + 1);
      const fontSize = label.length > 1 ? 9 : 11;
      context.fillStyle = style.textColor || "#ffffff";
      context.font = `bold ${fontSize}px Verdana, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(label, point.x, point.y);
    });

    context.restore();
  }

  function startMinimapOverlay() {
    if (minimapOverlayState.timerId != null) {
      return;
    }

    ensureMinimapOverlayStyle();
    renderMinimapOverlay();
    minimapOverlayState.timerId = window.setInterval(renderMinimapOverlay, 250);
  }

  function stopMinimapOverlay() {
    if (minimapOverlayState.timerId != null) {
      window.clearInterval(minimapOverlayState.timerId);
      minimapOverlayState.timerId = null;
    }

    destroyMinimapOverlayElements();
  }

  function getNearbyTransitionTiles(position, waypoint, radius = 8) {
    if (!position) {
      return [];
    }

    return getLoadedTiles()
      .map((tile) => ({ tile, position: getTilePosition(tile) }))
      .filter((entry) =>
        entry.position &&
        entry.position.z === position.z &&
        Math.abs(entry.position.x - position.x) <= radius &&
        Math.abs(entry.position.y - position.y) <= radius &&
        isTransitionCandidateTile(entry.tile, waypoint, position)
      );
  }

  function findTransitionTileNearPosition(position, waypoint, radius = 1) {
    if (!position) {
      return null;
    }

    let best = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    getNearbyTransitionTiles(position, waypoint, radius).forEach((entry) => {
      const distance = getDistance(position, entry.position);
      if (!Number.isFinite(distance)) {
        return;
      }

      if (distance < bestDistance) {
        bestDistance = distance;
        best = entry;
      }
    });

    return best;
  }

  function findBestKnownTransition(position, waypoint) {
    if (!position || !waypoint) {
      return null;
    }

    let best = null;
    let bestScore = Number.POSITIVE_INFINITY;

    transitions.forEach((transition) => {
      if (transition.from.z !== position.z || transition.to.z !== waypoint.z) {
        return;
      }

      const playerDistance = getDistance(position, transition.from);
      const landingDistance = getDistance(transition.to, waypoint);
      if (!Number.isFinite(playerDistance) || !Number.isFinite(landingDistance)) {
        return;
      }

      const score = playerDistance * 10 + landingDistance;
      if (score < bestScore) {
        bestScore = score;
        best = transition;
      }
    });

    return best;
  }

  function findNearbyTransitionTile(position, waypoint) {
    if (!position || !waypoint) {
      return null;
    }

    const waypointDistance = Math.abs(position.x - waypoint.x) + Math.abs(position.y - waypoint.y);
    const radius = Math.max(4, Math.min(20, waypointDistance + 2));
    let best = null;
    let bestScore = Number.POSITIVE_INFINITY;

    getNearbyTransitionTiles(position, waypoint, radius).forEach((entry) => {
      const playerDistance = getDistance(position, entry.position);
      const tileToWaypointDistance =
        Math.abs(entry.position.x - waypoint.x) + Math.abs(entry.position.y - waypoint.y);
      const score =
        playerDistance * 10 +
        tileToWaypointDistance +
        getFloorChangeTileBias(entry.tile, position, waypoint);

      if (score < bestScore) {
        bestScore = score;
        best = {
          tile: entry.tile,
          position: entry.position,
          playerDistance,
          waypointDistance: tileToWaypointDistance,
        };
      }
    });

    return best;
  }

  function getWaypointTolerance(waypoint) {
    const action = waypoint?.action || defaultWaypointAction;
    const baseTolerance = Math.max(0, Number(config.waypointTolerance) || 0);
    if (action === "node") {
      return Math.max(baseTolerance, 2);
    }
    if (action === "walk") {
      return Math.max(baseTolerance, 1);
    }
    return baseTolerance;
  }

  function isAtWaypoint(position, waypoint) {
    const distance = getDistanceToWaypoint(position, waypoint);
    if (!Number.isFinite(distance)) {
      return false;
    }

    return distance <= getWaypointTolerance(waypoint);
  }

  function goToWaypoint(waypoint) {
    const from = bot.getPlayerPosition();
    if (!from || !waypoint) {
      return false;
    }

    const to = new Position(waypoint.x, waypoint.y, waypoint.z);

    try {
      window.gameClient?.world?.pathfinder?.findPath?.(from, to);
      state.lastPathAt = Date.now();
      bot.log("cave pathing to waypoint", {
        ...waypoint,
        index: state.currentIndex + 1,
        total: route.length,
      });
      return true;
    } catch (error) {
      bot.log("cave pathing failed", { ...waypoint, error: error?.message || error });
      return false;
    }
  }

  function goToPosition(position) {
    if (!position) {
      return false;
    }

    return goToWaypoint(position);
  }

  function markPendingTransitionSource(source) {
    const normalized = normalizePosition(source);
    if (!normalized) {
      return;
    }

    state.pendingTransitionSource = {
      ...normalized,
      at: Date.now(),
    };
  }

  function upsertTransition(from, to) {
    const normalizedFrom = normalizePosition(from);
    const normalizedTo = normalizePosition(to);
    if (!normalizedFrom || !normalizedTo || normalizedFrom.z === normalizedTo.z) {
      return null;
    }

    const key = getPositionKey(normalizedFrom);
    const index = transitions.findIndex((transition) => getPositionKey(transition.from) === key);
    const next = {
      from: normalizedFrom,
      to: normalizedTo,
      count: index >= 0 ? transitions[index].count + 1 : 1,
      lastSeenAt: Date.now(),
    };

    if (index >= 0) {
      transitions[index] = next;
    } else {
      transitions.push(next);
    }

    persistTransitions();
    bot.log("cave learned floor transition", next);
    return cloneValue(next);
  }

  function resolveObservedTransitionSource(previousPosition) {
    const pending = normalizePosition(state.pendingTransitionSource);
    if (pending && pending.z === previousPosition.z) {
      return pending;
    }

    const currentTile = getTileAt(previousPosition);
    if (currentTile && isFloorChangeTile(currentTile)) {
      return previousPosition;
    }

    const nearby = findTransitionTileNearPosition(previousPosition, null, 1);
    if (nearby?.position) {
      return nearby.position;
    }

    return null;
  }

  function observePosition() {
    const current = normalizePosition(bot.getPlayerPosition());
    if (!current) {
      return;
    }

    const previous = state.lastObservedPosition;
    if (previous && !isSameTile(previous, current) && previous.z !== current.z) {
      const source = resolveObservedTransitionSource(previous);
      if (source) {
        upsertTransition(source, current);
      }
      state.pendingTransitionSource = null;
    }

    state.lastObservedPosition = current;
  }

  function getEquipment() {
    return window.gameClient?.player?.equipment || null;
  }

  function getOpenContainers() {
    return Array.from(window.gameClient?.player?.__openedContainers || []);
  }

  function findAdjacentWalkablePosition(targetPosition, playerPosition) {
    if (!targetPosition || !playerPosition) {
      return null;
    }

    const offsets = [
      { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
      { x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 },
    ];

    offsets.sort((a, b) => {
      const da = Math.abs(targetPosition.x + a.x - playerPosition.x) +
        Math.abs(targetPosition.y + a.y - playerPosition.y);
      const db = Math.abs(targetPosition.x + b.x - playerPosition.x) +
        Math.abs(targetPosition.y + b.y - playerPosition.y);
      return da - db;
    });

    for (const offset of offsets) {
      const position = new Position(
        targetPosition.x + offset.x,
        targetPosition.y + offset.y,
        targetPosition.z
      );
      const tile = window.gameClient?.world?.getTileFromWorldPosition?.(position);
      if (tile?.isWalkable?.()) {
        return normalizePosition(position);
      }
    }

    return null;
  }

  function isRopeItem(item) {
    const name = getThingName(item);
    return !!name && ropeNamePattern.test(name);
  }

  function isShovelItem(item) {
    const name = getThingName(item);
    return !!name && shovelNamePattern.test(name);
  }

  function findToolSource(predicate) {
    const equipment = getEquipment();

    if (equipment?.slots) {
      for (let slotIndex = 0; slotIndex < equipment.slots.length; slotIndex += 1) {
        const item = equipment.getSlotItem?.(slotIndex);
        if (predicate(item)) {
          return { which: equipment, index: slotIndex, item, location: "equipment" };
        }
      }
    }

    for (const container of getOpenContainers()) {
      const slots = container?.slots || [];
      for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
        const item = container.getSlotItem?.(slotIndex);
        if (predicate(item)) {
          return { which: container, index: slotIndex, item, location: "container" };
        }
      }
    }

    return null;
  }

  function findRopeSource() {
    return findToolSource(isRopeItem);
  }

  function findShovelSource() {
    return findToolSource(isShovelItem);
  }

  function useToolOnTile(tool, targetTile, targetPosition, actionLabel, now = Date.now()) {
    if (!tool || !targetTile || !targetPosition) {
      return false;
    }

    const playerPosition = normalizePosition(bot.getPlayerPosition());
    if (!playerPosition) {
      return false;
    }

    if (!isAdjacentTile(playerPosition, targetPosition)) {
      const adjacentPosition = findAdjacentWalkablePosition(targetPosition, playerPosition);
      if (adjacentPosition) {
        return goToPosition(adjacentPosition);
      }
    }

    window.gameClient?.mouse?.__handleItemUseWith?.(
      { which: tool.which, index: tool.index },
      { which: targetTile, index: 0xFF }
    );
    state.lastStairsUseAt = now;
    state.lastPathAt = now;
    markPendingTransitionSource(targetPosition);
    bot.log(actionLabel, {
      source: targetPosition,
      toolLocation: tool.location,
      toolSlot: tool.index,
      toolName: getThingName(tool.item),
    });
    return true;
  }

  function useRopeOnTile(targetTile, targetPosition, now = Date.now()) {
    return useToolOnTile(
      findRopeSource(),
      targetTile,
      targetPosition,
      "cave roped transition tile",
      now
    );
  }

  function useShovelOnTile(targetTile, targetPosition, now = Date.now()) {
    return useToolOnTile(
      findShovelSource(),
      targetTile,
      targetPosition,
      "cave shoveled transition tile",
      now
    );
  }

  function useFloorChangeTile(target, waypoint, now = Date.now()) {
    const position = normalizePosition(bot.getPlayerPosition());
    const targetPosition = normalizePosition(target?.position);
    const targetTile = target?.tile || (targetPosition ? getTileAt(targetPosition) : null);
    if (!position || !targetPosition || !targetTile) {
      return false;
    }

    if (now - state.lastStairsUseAt < 1200) {
      return true;
    }

    if (waypoint?.z < position.z && isRopeTargetTile(targetTile)) {
      return useRopeOnTile(targetTile, targetPosition, now);
    }

    if (!isFloorChangeTile(targetTile)) {
      if (waypoint?.z > position.z && isShovelTargetTile(targetTile)) {
        return useShovelOnTile(targetTile, targetPosition, now);
      }
      return false;
    }

    if (isLadderTile(targetTile)) {
      window.gameClient?.mouse?.use?.({ which: targetTile, index: 0xFF });
      state.lastStairsUseAt = now;
      state.lastPathAt = now;
      markPendingTransitionSource(targetPosition);
      bot.log("cave used ladder tile", {
        source: targetPosition,
        targetZ: waypoint?.z ?? null,
      });
      return true;
    }

    if (!isSameTile(position, targetPosition)) {
      return goToPosition(targetPosition);
    }

    const currentTile = getTileAt(position);
    if (!currentTile || !isFloorChangeTile(currentTile)) {
      return false;
    }

    window.gameClient?.mouse?.use?.({ which: currentTile, index: 0xFF });
    state.lastStairsUseAt = now;
    state.lastPathAt = now;
    markPendingTransitionSource(position);
    bot.log("cave used floor-change tile", {
      source: position,
      targetZ: waypoint?.z ?? null,
    });
    return true;
  }

  function useTileDirect(targetTile, targetPosition, actionLabel, now = Date.now()) {
    if (!targetTile || !targetPosition) return false;
    const playerPosition = normalizePosition(bot.getPlayerPosition());
    if (!playerPosition) return false;

    if (!isAdjacentTile(playerPosition, targetPosition) && !isSameTile(playerPosition, targetPosition)) {
      const adjacentPosition = findAdjacentWalkablePosition(targetPosition, playerPosition);
      if (adjacentPosition) {
        return goToPosition(adjacentPosition);
      }
      return false;
    }

    window.gameClient?.mouse?.use?.({ which: targetTile, index: 0xFF });
    state.lastStairsUseAt = now;
    state.lastPathAt = now;
    markPendingTransitionSource(targetPosition);
    bot.log(actionLabel, { source: targetPosition });
    return true;
  }

  function handleActionWaypoint(waypoint, position, now = Date.now()) {
    const action = waypoint?.action || defaultWaypointAction;

    if (action === "label") {
      advanceWaypoint();
      return true;
    }

    if (action !== "rope" && action !== "ladder" && action !== "shovel" && action !== "use") {
      return false;
    }

    if (now - state.lastStairsUseAt < 1200) {
      return true;
    }

    const targetPosition = { x: waypoint.x, y: waypoint.y, z: waypoint.z };
    const targetTile = getTileAt(targetPosition);
    if (!targetTile) {
      const adjacentPosition = findAdjacentWalkablePosition(targetPosition, position);
      if (adjacentPosition) {
        return goToPosition(adjacentPosition);
      }
      return false;
    }

    if (action === "rope") {
      const rope = findRopeSource();
      if (!rope) {
        bot.log("cave waypoint needs rope but none found", { waypoint });
        return false;
      }
      return useToolOnTile(rope, targetTile, targetPosition, "cave waypoint rope", now);
    }

    if (action === "shovel") {
      const shovel = findShovelSource();
      if (!shovel) {
        bot.log("cave waypoint needs shovel but none found", { waypoint });
        return false;
      }
      return useToolOnTile(shovel, targetTile, targetPosition, "cave waypoint shovel", now);
    }

    if (action === "ladder") {
      return useTileDirect(targetTile, targetPosition, "cave waypoint ladder", now);
    }

    if (action === "use") {
      const fired = useTileDirect(targetTile, targetPosition, "cave waypoint use", now);
      if (fired) {
        advanceWaypoint();
      }
      return fired;
    }

    return false;
  }

  function isReachableForMelee(monster, playerPosition) {
    const pos = monster?.getPosition?.() || monster?.__position;
    if (!pos || pos.z !== playerPosition.z) return false;

    const offsets = [
      { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
      { x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 },
    ];

    const pathfinder = window.gameClient?.world?.pathfinder;
    const startTile = getTileAt(playerPosition);
    if (!pathfinder || !startTile || typeof pathfinder.search !== "function") {
      const dx = Math.abs(pos.x - playerPosition.x);
      const dy = Math.abs(pos.y - playerPosition.y);
      return Math.max(dx, dy) <= 1;
    }

    for (const offset of offsets) {
      const tx = pos.x + offset.x;
      const ty = pos.y + offset.y;
      if (tx === playerPosition.x && ty === playerPosition.y) return true;
      const tile = getTileAt({ x: tx, y: ty, z: pos.z });
      if (!tile?.isWalkable?.()) continue;
      try {
        const path = pathfinder.search(startTile, tile);
        if (Array.isArray(path) && path.length > 0) return true;
      } catch (error) {}
    }
    return false;
  }

  function getReachableMonsterCount() {
    const playerPosition = normalizePosition(bot.getPlayerPosition());
    if (!playerPosition) return 0;

    const monsters = bot.xray?.getVisibleMonsters?.({ sameFloorOnly: true }) || [];
    if (!monsters.length) return 0;

    const pauseRange = Math.max(1, Number(config.monsterPauseRange) || 10);
    const playerId = window.gameClient?.player?.id;

    let count = 0;
    for (const monster of monsters) {
      if (!monster) continue;
      if (monster.masterId === playerId) continue;
      const pos = monster.getPosition?.() || monster.__position;
      if (!pos || pos.z !== playerPosition.z) continue;
      const dist = Math.max(Math.abs(pos.x - playerPosition.x), Math.abs(pos.y - playerPosition.y));
      if (dist > pauseRange) continue;
      count += 1;
      if (count >= 8) return count;
    }
    return count;
  }

  function handleFloorChange(waypoint, now = Date.now()) {
    const position = normalizePosition(bot.getPlayerPosition());
    if (!position || !waypoint || position.z === waypoint.z) {
      return false;
    }

    const visibleCandidate = findNearbyTransitionTile(position, waypoint);
    if (visibleCandidate) {
      const moved = useFloorChangeTile(visibleCandidate, waypoint, now);
      if (moved) {
        bot.log("cave probing visible floor-change tile", {
          tileX: visibleCandidate.position.x,
          tileY: visibleCandidate.position.y,
          tileZ: visibleCandidate.position.z,
          targetZ: waypoint.z,
        });
        return true;
      }
    }

    const knownTransition = findBestKnownTransition(position, waypoint);
    if (knownTransition) {
      const target = {
        tile: getTileAt(knownTransition.from),
        position: knownTransition.from,
      };
      const moved = useFloorChangeTile(target, waypoint, now);
      if (moved) {
        bot.log("cave using learned floor transition", {
          from: knownTransition.from,
          to: knownTransition.to,
          waypoint,
        });
        return true;
      }

      bot.log("cave learned transition unavailable, falling back to live scan", {
        from: knownTransition.from,
        to: knownTransition.to,
        waypoint,
      });
    }
    return false;
  }

  function advanceWaypoint() {
    if (!route.length) {
      return null;
    }

    if (route.length === 1) {
      return route[0];
    }

    let nextIndex = state.currentIndex + state.direction;

    if (nextIndex >= route.length) {
      state.direction = -1;
      nextIndex = route.length - 2;
    } else if (nextIndex < 0) {
      state.direction = 1;
      nextIndex = 1;
    }

    state.currentIndex = Math.max(0, Math.min(route.length - 1, nextIndex));

    const nextWaypoint = getCurrentWaypoint();
    bot.log("cave advanced waypoint", {
      index: state.currentIndex + 1,
      total: route.length,
      direction: state.direction,
      waypoint: nextWaypoint,
    });
    return nextWaypoint;
  }

  function scheduleNextTick() {
    if (!state.running) return;

    state.timerId = window.setTimeout(() => {
      tick();
    }, config.tickMs);
  }

  function tick() {
    if (!state.running) return;

    try {
      observePosition();

      if (state.userPaused) {
        state.lastProgressAt = Date.now();
        return;
      }

      if (!route.length) {
        stop();
        return;
      }

      const position = normalizePosition(bot.getPlayerPosition());
      const positionKey = getPositionKey(position);
      const now = Date.now();

      // Update movement tracker every tick — needed for the combat-stall
      // failsafe below.
      if (positionKey && positionKey !== state.lastPositionKey) {
        state.lastPositionKey = positionKey;
        state.lastProgressAt = now;
      }

      const playerHasTarget = !!window.gameClient?.player?.__target;
      const attackStatus = bot.attack?.status?.() || null;
      const reachableMonsters = getReachableMonsterCount();
      const combatVisible =
        playerHasTarget ||
        reachableMonsters > 0 ||
        (!!attackStatus?.combatActive && Number(attackStatus?.combatDurationMs || 0) < 60000);

      // While ANY monster is on the battle list, cave stays parked so
      // auto-attack can engage them. BUT: if the player hasn't moved for
      // combatStallMs (default 5s), it means auto-attack is in a
      // skip/re-target loop on something it can't reach — force-resume so
      // the bot doesn't get permanently stuck. Combat that's actually
      // happening keeps moving the player (push from damage, diagonal
      // step, etc.) and resets lastProgressAt, so legitimate fights
      // don't trip this.
      const combatStallMs = Math.max(2000, Math.min(15000, Number(config.combatStallMs) || 5000));
      const stalledForMs = state.lastProgressAt ? (now - state.lastProgressAt) : 0;
      const combatStalled = combatVisible && stalledForMs >= combatStallMs;

      if (combatVisible && !combatStalled) {
        if (!state.pausedForCombat) {
          state.pausedForCombat = true;
          state.lastProgressAt = now;
          bot.log("cave paused for combat", {
            playerHasTarget,
            reachableMonsters,
            combatDurationMs: Number(attackStatus?.combatDurationMs || 0),
          });
        }
        return;
      }

      if (combatStalled) {
        bot.log("cave failsafe — combat stuck " + Math.round(stalledForMs / 1000) + "s, resuming", {
          reachableMonsters,
          stalledForMs,
        });
        try { bot.attack?.clearSkipList?.(); } catch (error) {}
      }

      if (state.pausedForCombat) {
        state.pausedForCombat = false;
        state.lastProgressAt = now;
      }

      const idleSnapMs = Math.max(2000, Number(config.idleSnapMs) || 10000);
      if (
        position &&
        state.lastProgressAt &&
        now - state.lastProgressAt >= idleSnapMs
      ) {
        const closestIndex = findClosestWaypointIndex(position);
        if (closestIndex !== state.currentIndex) {
          bot.log("cave idle: snapping to nearest waypoint", {
            fromIndex: state.currentIndex + 1,
            toIndex: closestIndex + 1,
            idleForMs: now - state.lastProgressAt,
          });
          state.currentIndex = closestIndex;
          state.direction = closestIndex >= route.length - 1 ? -1 : 1;
          if (route.length <= 1) state.direction = 1;
          state.lastPathAt = 0;
        } else if (route.length > 1) {
          // Snap says "you're already on the closest waypoint" yet we
          // haven't moved in idleSnapMs — the pathfinder can't reach the
          // current waypoint (closed door, blocked tile, isolated alcove).
          // Force-advance past it so the route keeps going.
          bot.log("cave idle failsafe: force-advancing past unreachable waypoint", {
            fromIndex: state.currentIndex + 1,
            total: route.length,
            idleForMs: now - state.lastProgressAt,
          });
          advanceWaypoint();
          state.lastPathAt = 0;
        }
        state.lastProgressAt = now;
      }

      let waypoint = getCurrentWaypoint();
      if (!waypoint) {
        stop();
        return;
      }

      const action = waypoint.action || defaultWaypointAction;
      const isFloorAction = action === "rope" || action === "ladder" || action === "shovel";
      const isPointAction = action === "use" || action === "label";

      if (isFloorAction && position && position.z === waypoint.z) {
        waypoint = advanceWaypoint();
        if (!waypoint) return;
      } else if (isAtWaypoint(position, waypoint) && !isFloorAction && !isPointAction) {
        waypoint = advanceWaypoint();
        if (!waypoint) return;
      }

      const currentAction = waypoint.action || defaultWaypointAction;
      const isAnyAction =
        currentAction === "rope" ||
        currentAction === "ladder" ||
        currentAction === "shovel" ||
        currentAction === "use" ||
        currentAction === "label";

      if (isAnyAction) {
        const handled = handleActionWaypoint(waypoint, position, now);
        if (handled) {
          return;
        }
      }

      if (position && waypoint.z !== position.z) {
        handleFloorChange(waypoint, now);
        return;
      }

      const shouldRepath =
        now - state.lastPathAt >= config.repathMs ||
        !state.lastProgressAt ||
        now - state.lastProgressAt >= config.repathMs;

      if (shouldRepath) {
        goToWaypoint(waypoint);
      }
    } catch (error) {
      bot.log("cave tick failed", error?.message || error);
    } finally {
      scheduleNextTick();
    }
  }

  function startObserver() {
    if (state.observerTimerId != null) {
      return;
    }

    state.observerTimerId = window.setInterval(() => {
      try {
        observePosition();
      } catch (error) {
        bot.log("cave observer failed", error?.message || error);
      }
    }, 200);
  }

  function stopObserver() {
    if (state.observerTimerId == null) {
      return;
    }

    window.clearInterval(state.observerTimerId);
    state.observerTimerId = null;
  }

  function handleServerCancel(message) {
    if (!state.running) return;
    const lower = String(message || "").toLowerCase();
    if (!(lower.includes("there is no way") || lower.includes("no way"))) return;

    const now = Date.now();
    const waypointKey = "wp-" + state.currentIndex;
    // Require the SAME waypoint to fail twice within 5s before reacting —
    // single "no way" can fire during normal walking when a tile briefly
    // changes state.
    if (state.lastNoWayWaypoint !== waypointKey || now - state.lastNoWayAt > 5000) {
      state.lastNoWayWaypoint = waypointKey;
      state.lastNoWayAt = now;
      return;
    }
    if (route.length > 1) {
      bot.log("cave: 'no way' confirmed on waypoint — advancing", {
        fromIndex: state.currentIndex + 1,
      });
      advanceWaypoint();
      state.lastPathAt = 0;
      state.lastProgressAt = now;
    }
    state.lastNoWayWaypoint = null;
    state.lastNoWayAt = 0;
  }

  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    persistConfig();

    if (!route.length) {
      bot.log("cave bot cannot start without waypoints");
      return false;
    }

    if (state.running) {
      bot.log("cave bot already running");
      return false;
    }

    const position = normalizePosition(bot.getPlayerPosition());
    state.running = true;
    state.currentIndex = findClosestWaypointIndex(position);
    state.direction = state.currentIndex >= route.length - 1 ? -1 : 1;
    if (route.length <= 1) {
      state.direction = 1;
    }
    state.lastPathAt = 0;
    state.lastPositionKey = getPositionKey(position);
    state.lastProgressAt = Date.now();
    state.pausedForCombat = false;
    if (!state.cancelMessageUnsubscribe && typeof bot.onCancelMessage === "function") {
      state.cancelMessageUnsubscribe = bot.onCancelMessage(handleServerCancel);
    }
    bot.log("cave bot started", {
      waypoints: route.length,
      currentIndex: state.currentIndex + 1,
      direction: state.direction,
      waypoint: getCurrentWaypoint(),
    });
    tick();
    return true;
  }

  function stop(options = {}) {
    const shouldPersistEnabled = options.persistEnabled !== false;
    state.running = false;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    if (shouldPersistEnabled) {
      config.enabled = false;
      persistConfig();
    }
    state.pausedForCombat = false;
    if (state.cancelMessageUnsubscribe) {
      try { state.cancelMessageUnsubscribe(); } catch (error) {}
      state.cancelMessageUnsubscribe = null;
    }
    bot.log("cave bot stopped");
    return true;
  }

  function addWaypoint(waypoint) {
    const normalized = normalizeWaypoint(waypoint);
    if (!normalized) {
      return null;
    }

    route.push(normalized);
    persistRoute();
    bot.log("cave waypoint added", { ...normalized, total: route.length });
    return cloneValue(normalized);
  }

  function addWaypointCurrentSpot(action = defaultWaypointAction, label = null) {
    const position = normalizePosition(bot.getPlayerPosition());
    if (!position) {
      bot.log("could not read current position for cave waypoint");
      return null;
    }

    const waypoint = { ...position, action };
    if (label) waypoint.label = label;
    return addWaypoint(waypoint);
  }

  function addRopeWaypointCurrentSpot() {
    return addWaypointCurrentSpot("rope");
  }

  function addLadderWaypointCurrentSpot() {
    return addWaypointCurrentSpot("ladder");
  }

  function addShovelWaypointCurrentSpot() {
    return addWaypointCurrentSpot("shovel");
  }

  function addUseWaypointCurrentSpot() {
    return addWaypointCurrentSpot("use");
  }

  function addStandWaypointCurrentSpot() {
    return addWaypointCurrentSpot("stand");
  }

  function addLabelWaypoint(label) {
    const position = normalizePosition(bot.getPlayerPosition());
    if (!position) {
      bot.log("could not read current position for label waypoint");
      return null;
    }

    return addWaypoint({ ...position, action: "label", label });
  }

  function setWaypointAction(index, action, label = null) {
    if (!route.length || index < 0 || index >= route.length) {
      return null;
    }

    const current = route[index];
    const next = normalizeWaypoint({ ...current, action, label: label ?? current.label });
    if (!next) return null;

    route[index] = next;
    persistRoute();
    bot.log("cave waypoint action updated", { index, ...next });
    return cloneValue(next);
  }

  function clearWaypoints() {
    route = [];
    state.currentIndex = 0;
    state.direction = 1;
    persistRoute();
    bot.log("cave route cleared");

    if (state.running) {
      stop();
    }

    return [];
  }

  function clearTransitions() {
    transitions = [];
    state.pendingTransitionSource = null;
    persistTransitions();
    bot.log("cave learned transitions cleared");
    return [];
  }

  function removeLastWaypoint() {
    if (!route.length) {
      return null;
    }

    const removed = route.pop();
    if (state.currentIndex >= route.length) {
      state.currentIndex = Math.max(0, route.length - 1);
    }
    if (route.length <= 1) {
      state.direction = 1;
    }
    persistRoute();
    bot.log("cave waypoint removed", removed);

    if (!route.length && state.running) {
      stop();
    }

    return removed;
  }

  function setCurrentIndex(index) {
    if (!route.length) {
      state.currentIndex = 0;
      state.direction = 1;
      return 0;
    }

    const nextIndex = Math.max(0, Math.min(route.length - 1, Math.trunc(Number(index) || 0)));
    state.currentIndex = nextIndex;
    state.direction = nextIndex >= route.length - 1 ? -1 : 1;
    if (route.length <= 1) {
      state.direction = 1;
    }
    return state.currentIndex;
  }

  function pause() {
    if (state.userPaused) return false;
    state.userPaused = true;
    bot.log("cave bot user-paused");
    return true;
  }

  function resume() {
    if (!state.userPaused) return false;
    state.userPaused = false;
    state.lastProgressAt = Date.now();
    state.lastPathAt = 0;
    bot.log("cave bot user-resumed");
    return true;
  }

  function togglePause() {
    if (state.userPaused) {
      resume();
      return false;
    }
    pause();
    return true;
  }

  function isPaused() {
    return !!state.userPaused;
  }

  function status() {
    const position = normalizePosition(bot.getPlayerPosition());
    const waypoint = getCurrentWaypoint();

    return {
      running: state.running,
      userPaused: state.userPaused,
      config: { ...config },
      route: getRoute(),
      transitions: getTransitions(),
      presetNames: getPresetNames(),
      activePresetName: getActivePresetName(),
      currentIndex: state.currentIndex,
      direction: state.direction,
      currentWaypoint: cloneValue(waypoint),
      distanceToWaypoint: getDistanceToWaypoint(position, waypoint),
      lastPathAt: state.lastPathAt,
      lastProgressAt: state.lastProgressAt,
      pendingTransitionSource: cloneValue(state.pendingTransitionSource),
      pausedForCombat: state.pausedForCombat,
    };
  }

  function updateConfig(nextConfig = {}) {
    Object.assign(config, nextConfig);
    persistConfig();
    bot.log("cave config updated", { ...config });
    return { ...config };
  }

  startObserver();
  bot.addCleanup(stopObserver);
  startMinimapOverlay();
  bot.addCleanup(stopMinimapOverlay);

  if (config.enabled && route.length) {
    start();
  }

  bot.cave = {
    start,
    stop,
    pause,
    resume,
    togglePause,
    isPaused,
    status,
    updateConfig,
    config,
    getRoute,
    getTransitions,
    getPresetNames,
    getActivePresetName,
    getCurrentWaypoint,
    createPreset,
    savePreset,
    loadPreset,
    deletePreset,
    addWaypoint,
    addWaypointCurrentSpot,
    addRopeWaypointCurrentSpot,
    addLadderWaypointCurrentSpot,
    addShovelWaypointCurrentSpot,
    addUseWaypointCurrentSpot,
    addStandWaypointCurrentSpot,
    addLabelWaypoint,
    setWaypointAction,
    waypointActions: Array.from(validWaypointActions),
    clearWaypoints,
    clearTransitions,
    removeLastWaypoint,
    setCurrentIndex,
    goToWaypoint,
    goToPosition,
    handleFloorChange,
    findClosestWaypointIndex,
    findRopeSource,
    findShovelSource,
    inspectNearbyTiles: (radius = 1) => {
      const position = normalizePosition(bot.getPlayerPosition());
      if (!position) {
        return [];
      }

      return getLoadedTiles()
        .map((tile) => ({ tile, position: getTilePosition(tile) }))
        .filter((entry) =>
          entry.position &&
          entry.position.z === position.z &&
          Math.abs(entry.position.x - position.x) <= radius &&
          Math.abs(entry.position.y - position.y) <= radius
        )
        .map((entry) => ({
          position: entry.position,
          isFloorChange: isFloorChangeTile(entry.tile),
          isHole: isHoleTile(entry.tile),
          isRopeTarget: isRopeTargetTile(entry.tile),
          isShovelTarget: isShovelTargetTile(entry.tile),
          names: getTileThings(entry.tile).map((thing) => getThingName(thing)).filter(Boolean),
        }));
    },
    isAtWaypoint,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installEquipRingModule = function installEquipRingModule(bot) {
  const configStorageKey = "minibiaCopilot.equipRing.config";
  const RING_SLOT = 8;
  const state = {
    running: false,
    timerId: null,
    lastEquipAt: 0,
  };
  let resumeListenersAttached = false;

  const config = Object.assign(
    {
      tickMs: 500,
      equipCooldownMs: 600,
      enabled: false,
      ringName: "",
      autoSwap: false,
    },
    bot.storage.get(configStorageKey, {})
  );
  config.tickMs = 500;

  function normalizeRingName(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function matchesDesiredRing(item) {
    const desired = normalizeRingName(config.ringName);
    if (!desired) return true;
    const itemName = normalizeRingName(getItemName(item));
    if (!itemName) return false;
    return itemName === desired || itemName.startsWith(desired + " ") || itemName.startsWith(desired + "(");
  }

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function getEquipment() {
    return window.gameClient?.player?.equipment || null;
  }

  function getOpenContainers() {
    return Array.from(window.gameClient?.player?.__openedContainers || []);
  }

  function getItemDefinition(item) {
    if (!item) return null;

    return (
      window.gameClient?.itemDefinitionsBySid?.[item.sid] ||
      window.gameClient?.itemDefinitions?.[item.id] ||
      null
    );
  }

  function getItemName(item) {
    const definition = getItemDefinition(item);
    return definition?.properties?.name || item?.name || "";
  }

  function isRingItem(item) {
    if (!item) {
      return false;
    }

    const definition = getItemDefinition(item);
    const slotType = String(
      definition?.properties?.slotType ||
      definition?.properties?.slot ||
      ""
    ).trim().toLowerCase();

    if (slotType === "ring") {
      return true;
    }

    return /\bring\b/i.test(getItemName(item));
  }

  function getEquippedRing() {
    const equipment = getEquipment();
    return equipment?.getSlotItem?.(RING_SLOT) || null;
  }

  function hasEquippedRing() {
    return !!getEquippedRing();
  }

  function findBestRingSource() {
    const equipment = getEquipment();
    if (!equipment) {
      return null;
    }

    let best = null;
    let bestCount = -1;

    const consider = (container, slotIndex, item) => {
      if (!isRingItem(item)) {
        return;
      }
      if (!matchesDesiredRing(item)) {
        return;
      }

      const count = (typeof item.getCount === "function" ? item.getCount() : item.count) || 1;
      if (count > bestCount) {
        bestCount = count;
        best = { container, slotIndex, item, count, name: getItemName(item) };
      }
    };

    for (let slotIndex = 0; slotIndex < equipment.slots.length; slotIndex += 1) {
      if (slotIndex === RING_SLOT) continue;
      consider(equipment, slotIndex, equipment.getSlotItem(slotIndex));
    }

    getOpenContainers().forEach((container) => {
      (container?.slots || []).forEach((slot, slotIndex) => {
        consider(container, slotIndex, container.getSlotItem(slotIndex));
      });
    });

    return best;
  }

  function findEmptyContainerSlot() {
    for (const container of getOpenContainers()) {
      const slots = container?.slots || [];
      for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
        const item = container.getSlotItem?.(slotIndex);
        if (!item) {
          return { container, slotIndex };
        }
      }
    }
    return null;
  }

  function getGateStatus(now = Date.now()) {
    const equipment = getEquipment();
    const equippedRing = getEquippedRing();
    const source = findBestRingSource();
    const cooldownRemainingMs = Math.max(0, config.equipCooldownMs - (now - state.lastEquipAt));
    const wrongRingEquipped = !!equippedRing && !matchesDesiredRing(equippedRing);
    const emptyBackpackSlot = wrongRingEquipped && config.autoSwap ? findEmptyContainerSlot() : null;
    const canSwap = wrongRingEquipped && config.autoSwap && !!emptyBackpackSlot;

    return {
      hasEquipment: !!equipment,
      hasRingEquipped: !!equippedRing,
      wrongRingEquipped,
      hasRingAvailable: !!source,
      cooldownReady: cooldownRemainingMs === 0,
      cooldownRemainingMs,
      source,
      canEquip:
        !!equipment &&
        !!source &&
        cooldownRemainingMs === 0 &&
        (!equippedRing || canSwap),
      canSwap,
    };
  }

  function canEquipRing(now = Date.now()) {
    return getGateStatus(now).canEquip;
  }

  function tryEquipRing(now = Date.now()) {
    if (!config.enabled) return false;
    const cooldownRemainingMs = Math.max(0, config.equipCooldownMs - (now - state.lastEquipAt));
    if (cooldownRemainingMs > 0) return false;

    const equipment = getEquipment();
    if (!equipment) return false;

    const equippedRing = getEquippedRing();

    if (equippedRing) {
      if (matchesDesiredRing(equippedRing)) return false;
      if (!config.autoSwap) return false;

      const emptyBackpackSlot = findEmptyContainerSlot();
      if (!emptyBackpackSlot) {
        bot.log("equip ring: cannot swap, no empty backpack slot");
        return false;
      }

      const ringCount = (typeof equippedRing.getCount === "function" ? equippedRing.getCount() : equippedRing.count) || 1;
      window.gameClient.send(new ItemMovePacket(
        { which: equipment, index: RING_SLOT },
        { which: emptyBackpackSlot.container, index: emptyBackpackSlot.slotIndex },
        ringCount
      ));
      state.lastEquipAt = now;
      bot.log("equip ring: unequipped wrong ring", {
        name: getItemName(equippedRing),
        toContainerId: emptyBackpackSlot.container?.__containerId ?? null,
        toSlot: emptyBackpackSlot.slotIndex,
      });
      return true;
    }

    const source = findBestRingSource();
    if (!source) return false;

    window.gameClient.send(new ItemMovePacket(
      { which: source.container, index: source.slotIndex },
      { which: equipment, index: RING_SLOT },
      source.count || 1
    ));
    state.lastEquipAt = now;
    bot.log("equipped ring", {
      name: source.name,
      fromContainerId: source.container?.__containerId ?? null,
      fromSlot: source.slotIndex,
    });
    return true;
  }

  function scheduleNextTick() {
    if (!state.running) return;

    state.timerId = window.setTimeout(() => {
      tick();
    }, config.tickMs);
  }

  function runImmediateTick() {
    if (!state.running) return;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    tick();
  }

  function handleResume() {
    if (document.hidden) {
      return;
    }

    runImmediateTick();
  }

  function attachResumeListeners() {
    if (resumeListenersAttached) {
      return;
    }

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);
    window.addEventListener("pageshow", handleResume);
    resumeListenersAttached = true;
  }

  function detachResumeListeners() {
    if (!resumeListenersAttached) {
      return;
    }

    document.removeEventListener("visibilitychange", handleResume);
    window.removeEventListener("focus", handleResume);
    window.removeEventListener("pageshow", handleResume);
    resumeListenersAttached = false;
  }

  function tick() {
    if (!state.running) return;

    try {
      tryEquipRing();
    } catch (error) {
      bot.log("equip ring tick failed", error?.message || error);
    } finally {
      scheduleNextTick();
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    config.tickMs = 500;
    persistConfig();

    if (state.running) {
      bot.log("equip ring already running");
      return false;
    }

    state.running = true;
    attachResumeListeners();
    bot.log("equip ring started", { ...config });
    tick();
    return true;
  }

  function stop(options = {}) {
    const shouldPersistEnabled = options.persistEnabled !== false;
    state.running = false;

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    detachResumeListeners();

    if (shouldPersistEnabled) {
      config.enabled = false;
      persistConfig();
    }
    bot.log("equip ring stopped");
    return true;
  }

  function status() {
    return {
      running: state.running,
      config: { ...config },
      gates: getGateStatus(),
      equippedRing: getEquippedRing(),
      lastEquipAt: state.lastEquipAt,
    };
  }

  function updateConfig(nextConfig = {}) {
    if (Object.prototype.hasOwnProperty.call(nextConfig, "ringName")) {
      nextConfig.ringName = String(nextConfig.ringName || "").trim();
    }
    Object.assign(config, nextConfig);
    config.tickMs = 500;
    persistConfig();
    bot.log("equip ring config updated", { ...config });
    return { ...config };
  }

  if (config.enabled) {
    start();
  }

  bot.equipRing = {
    start,
    stop,
    status,
    updateConfig,
    config,
    getEquippedRing,
    hasEquippedRing,
    findBestRingSource,
    getGateStatus,
    canEquipRing,
    tryEquipRing,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installEquipAmuletModule = function installEquipAmuletModule(bot) {
  const configStorageKey = "minibiaCopilot.equipAmulet.config";
  const NECKLACE_SLOT = 7;
  const state = {
    running: false,
    timerId: null,
    lastEquipAt: 0,
  };
  let resumeListenersAttached = false;

  const config = Object.assign(
    {
      tickMs: 500,
      equipCooldownMs: 600,
      enabled: false,
      amuletName: "stone skin amulet",
      autoSwap: false,
    },
    bot.storage.get(configStorageKey, {})
  );
  config.tickMs = 500;

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function normalizeAmuletName(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function getEquipment() {
    return window.gameClient?.player?.equipment || null;
  }

  function getOpenContainers() {
    return Array.from(window.gameClient?.player?.__openedContainers || []);
  }

  function getItemDefinition(item) {
    if (!item) return null;
    return (
      window.gameClient?.itemDefinitionsBySid?.[item.sid] ||
      window.gameClient?.itemDefinitions?.[item.id] ||
      null
    );
  }

  function getItemName(item) {
    const definition = getItemDefinition(item);
    return definition?.properties?.name || item?.name || "";
  }

  function isAmuletItem(item) {
    if (!item) return false;
    const definition = getItemDefinition(item);
    const slotType = String(
      definition?.properties?.slotType ||
      definition?.properties?.slot ||
      ""
    ).trim().toLowerCase();
    if (slotType === "necklace" || slotType === "amulet") return true;
    return /\b(amulet|necklace)\b/i.test(getItemName(item));
  }

  function matchesDesiredAmulet(item) {
    const desired = normalizeAmuletName(config.amuletName);
    if (!desired) return true;
    const itemName = normalizeAmuletName(getItemName(item));
    if (!itemName) return false;
    return itemName === desired || itemName.startsWith(desired + " ") || itemName.startsWith(desired + "(");
  }

  function getEquippedAmulet() {
    const equipment = getEquipment();
    return equipment?.getSlotItem?.(NECKLACE_SLOT) || null;
  }

  function hasEquippedAmulet() {
    return !!getEquippedAmulet();
  }

  function findBestAmuletSource() {
    const equipment = getEquipment();
    if (!equipment) return null;

    let best = null;
    let bestCount = -1;

    const consider = (container, slotIndex, item) => {
      if (!isAmuletItem(item)) return;
      if (!matchesDesiredAmulet(item)) return;
      const count = (typeof item.getCount === "function" ? item.getCount() : item.count) || 1;
      if (count > bestCount) {
        bestCount = count;
        best = { container, slotIndex, item, count, name: getItemName(item) };
      }
    };

    for (let slotIndex = 0; slotIndex < equipment.slots.length; slotIndex += 1) {
      if (slotIndex === NECKLACE_SLOT) continue;
      consider(equipment, slotIndex, equipment.getSlotItem(slotIndex));
    }

    getOpenContainers().forEach((container) => {
      (container?.slots || []).forEach((slot, slotIndex) => {
        consider(container, slotIndex, container.getSlotItem(slotIndex));
      });
    });

    return best;
  }

  function findEmptyContainerSlot() {
    for (const container of getOpenContainers()) {
      const slots = container?.slots || [];
      for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
        const item = container.getSlotItem?.(slotIndex);
        if (!item) return { container, slotIndex };
      }
    }
    return null;
  }

  function getGateStatus(now = Date.now()) {
    const equipment = getEquipment();
    const equippedAmulet = getEquippedAmulet();
    const source = findBestAmuletSource();
    const cooldownRemainingMs = Math.max(0, config.equipCooldownMs - (now - state.lastEquipAt));
    const wrongAmuletEquipped = !!equippedAmulet && !matchesDesiredAmulet(equippedAmulet);
    const emptyBackpackSlot = wrongAmuletEquipped && config.autoSwap ? findEmptyContainerSlot() : null;
    const canSwap = wrongAmuletEquipped && config.autoSwap && !!emptyBackpackSlot;

    return {
      hasEquipment: !!equipment,
      hasAmuletEquipped: !!equippedAmulet,
      wrongAmuletEquipped,
      hasAmuletAvailable: !!source,
      cooldownReady: cooldownRemainingMs === 0,
      cooldownRemainingMs,
      source,
      canEquip:
        !!equipment &&
        !!source &&
        cooldownRemainingMs === 0 &&
        (!equippedAmulet || canSwap),
      canSwap,
    };
  }

  function canEquipAmulet(now = Date.now()) {
    return getGateStatus(now).canEquip;
  }

  function tryEquipAmulet(now = Date.now()) {
    if (!config.enabled) return false;
    const cooldownRemainingMs = Math.max(0, config.equipCooldownMs - (now - state.lastEquipAt));
    if (cooldownRemainingMs > 0) return false;

    const equipment = getEquipment();
    if (!equipment) return false;

    const equippedAmulet = getEquippedAmulet();

    if (equippedAmulet) {
      if (matchesDesiredAmulet(equippedAmulet)) return false;
      if (!config.autoSwap) return false;

      const emptyBackpackSlot = findEmptyContainerSlot();
      if (!emptyBackpackSlot) {
        bot.log("equip amulet: cannot swap, no empty backpack slot");
        return false;
      }

      const amuletCount = (typeof equippedAmulet.getCount === "function" ? equippedAmulet.getCount() : equippedAmulet.count) || 1;
      window.gameClient.send(new ItemMovePacket(
        { which: equipment, index: NECKLACE_SLOT },
        { which: emptyBackpackSlot.container, index: emptyBackpackSlot.slotIndex },
        amuletCount
      ));
      state.lastEquipAt = now;
      bot.log("equip amulet: unequipped wrong amulet", {
        name: getItemName(equippedAmulet),
        toContainerId: emptyBackpackSlot.container?.__containerId ?? null,
        toSlot: emptyBackpackSlot.slotIndex,
      });
      return true;
    }

    const source = findBestAmuletSource();
    if (!source) return false;

    window.gameClient.send(new ItemMovePacket(
      { which: source.container, index: source.slotIndex },
      { which: equipment, index: NECKLACE_SLOT },
      source.count || 1
    ));
    state.lastEquipAt = now;
    bot.log("equipped amulet", {
      name: source.name,
      fromContainerId: source.container?.__containerId ?? null,
      fromSlot: source.slotIndex,
    });
    return true;
  }

  function scheduleNextTick() {
    if (!state.running) return;
    state.timerId = window.setTimeout(() => tick(), config.tickMs);
  }

  function runImmediateTick() {
    if (!state.running) return;
    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }
    tick();
  }

  function handleResume() {
    if (document.hidden) return;
    runImmediateTick();
  }

  function attachResumeListeners() {
    if (resumeListenersAttached) return;
    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);
    window.addEventListener("pageshow", handleResume);
    resumeListenersAttached = true;
  }

  function detachResumeListeners() {
    if (!resumeListenersAttached) return;
    document.removeEventListener("visibilitychange", handleResume);
    window.removeEventListener("focus", handleResume);
    window.removeEventListener("pageshow", handleResume);
    resumeListenersAttached = false;
  }

  function tick() {
    if (!state.running) return;
    try {
      tryEquipAmulet();
    } catch (error) {
      bot.log("equip amulet tick failed", error?.message || error);
    } finally {
      scheduleNextTick();
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    config.tickMs = 500;
    persistConfig();
    if (state.running) {
      bot.log("equip amulet already running");
      return false;
    }
    state.running = true;
    attachResumeListeners();
    bot.log("equip amulet started", { ...config });
    tick();
    return true;
  }

  function stop(options = {}) {
    const shouldPersistEnabled = options.persistEnabled !== false;
    state.running = false;
    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }
    detachResumeListeners();
    if (shouldPersistEnabled) {
      config.enabled = false;
      persistConfig();
    }
    bot.log("equip amulet stopped");
    return true;
  }

  function status() {
    return {
      running: state.running,
      config: { ...config },
      gates: getGateStatus(),
      equippedAmulet: getEquippedAmulet(),
      lastEquipAt: state.lastEquipAt,
    };
  }

  function updateConfig(nextConfig = {}) {
    if (Object.prototype.hasOwnProperty.call(nextConfig, "amuletName")) {
      nextConfig.amuletName = String(nextConfig.amuletName || "").trim();
    }
    Object.assign(config, nextConfig);
    config.tickMs = 500;
    persistConfig();
    bot.log("equip amulet config updated", { ...config });
    return { ...config };
  }

  if (config.enabled) {
    start();
  }

  bot.equipAmulet = {
    start,
    stop,
    status,
    updateConfig,
    config,
    getEquippedAmulet,
    hasEquippedAmulet,
    findBestAmuletSource,
    getGateStatus,
    canEquipAmulet,
    tryEquipAmulet,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

// Auto Eat: actua SOLO cuando el contador visible de Food llega exactamente a 0.
// Si no encuentra el dato o hay lecturas contradictorias, no activa la hotbar.
window.__minibiaCopilotBundle.installAutoEatModule = function installAutoEatModule(bot) {
  "use strict";

  const storageKey = "minibiaCopilot.eat.config";
  const config = Object.assign({
    enabled: false,
    eatHotbarSlot: 10,
    tickMs: 1000,
    confirmMs: 1800,
    retryMs: 3000,
    maxFailedAttempts: 2,
  }, bot.storage?.get?.(storageKey, {}) || {});

  // Migración desde versiones que utilizaban un temporizador fijo.
  delete config.eatIntervalMs;

  const state = {
    running: false,
    timerId: null,
    pending: null,
    lastFood: null,
    lastFoodRaw: null,
    lastFoodSource: null,
    lastError: null,
    lastAction: null,
    lastAttemptAt: 0,
    failedAttempts: 0,
    awaitingFoodReset: false,
  };

  function save() {
    bot.storage?.set?.(storageKey, { ...config });
  }

  function visible(node) {
    if (!node?.isConnected || !node.getClientRects().length) return false;
    const style = window.getComputedStyle(node);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  // Selector confirmado en la sesión real de Minibia:
  // <div class="outer-skill-wrapper" skill="food"> ... <span class="skill">00:00</span>
  // Solo leemos el indicador Food de la interfaz visible; nunca gameClient.
  function parseFoodClock(value) {
    const text = String(value ?? "").trim();
    const match = text.match(/^(\d{1,5}):(\d{2})$/);
    if (!match) return null;
    const first = Number(match[1]);
    const second = Number(match[2]);
    if (!Number.isSafeInteger(first) || second >= 60) return null;
    // El valor solo se utiliza para reconocer el cero y confirmar el cambio.
    return first * 60 + second;
  }

  function foodCandidates() {
    return [...document.querySelectorAll('.outer-skill-wrapper[skill="food"] .skill')]
      .filter(visible)
      .map(node => ({
        food: parseFoodClock(node.textContent),
        raw: String(node.textContent ?? "").trim(),
        source: '.outer-skill-wrapper[skill="food"] .skill',
      }));
  }

  function readFood() {
    const candidates = foodCandidates();
    if (candidates.length === 0) {
      return { value: null, raw: null, source: null, reason: "Food no está visible en el cliente" };
    }
    if (candidates.some(item => item.food === null)) {
      return { value: null, raw: null, source: null, reason: "Formato del contador Food desconocido" };
    }
    const values = [...new Set(candidates.map(item => item.food))];
    if (values.length !== 1) {
      return { value: null, raw: null, source: null, reason: "Hay varios contadores Food con valores distintos" };
    }
    return { value: values[0], raw: candidates[0].raw, source: candidates[0].source, reason: null };
  }

  function findFoodHotbar() {
    const slot = Number(config.eatHotbarSlot);
    if (!Number.isInteger(slot) || slot < 1 || slot > 12) return null;
    const key = "F" + slot;
    const matches = [...document.querySelectorAll(".hotbar-item")].filter(node => {
      const title = node.getAttribute("title") || "";
      return visible(node) && node.querySelector(".hotbar-key")?.textContent?.trim() === key && /^(Use Item|Eat Food|Eat|Comer)$/i.test(title.trim());
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function itemCount(node) {
    const raw = node?.querySelector(".hotbar-text")?.getAttribute("data-count");
    return typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : null;
  }

  function stop(options = {}) {
    state.running = false;
    if (state.timerId !== null) window.clearTimeout(state.timerId);
    state.timerId = null;
    state.pending = null;
    if (options.reason) state.lastError = String(options.reason);
    if (options.persistEnabled !== false) {
      config.enabled = false;
      save();
    }
    return true;
  }

  function verifyPending(now, foodResult) {
    const pending = state.pending;
    if (!pending || now - pending.at < config.confirmMs) return;
    const after = itemCount(findFoodHotbar());
    const consumed = pending.countBefore !== null && after !== null && after < pending.countBefore;
    const foodIncreased = foodResult.value !== null && foodResult.value > 0;
    // Solo el contador Food confirma que el personaje volvió a estar alimentado.
    // Consumir un objeto sin aumentar Food no confirma la acción.
    const confirmed = foodIncreased;

    state.lastAction = {
      slot: pending.slot,
      foodBefore: pending.foodBefore,
      foodAfter: foodResult.value,
      countBefore: pending.countBefore,
      countAfter: after,
      itemConsumed: consumed,
      confirmed,
      at: new Date(pending.at).toISOString(),
    };
    state.pending = null;
    if (confirmed) {
      state.failedAttempts = 0;
      // Después de comer, exigir observar Food > 0 antes de permitir otro uso.
      state.awaitingFoodReset = true;
    } else {
      state.failedAttempts++;
      if (state.failedAttempts >= config.maxFailedAttempts) {
        stop({ reason: "Food sigue en 0 y no se confirmó el consumo. Auto Eat detenido." });
      }
    }
  }

  function check() {
    const now = Date.now();
    const foodResult = readFood();
    state.lastFood = foodResult.value;
    state.lastFoodRaw = foodResult.raw;
    state.lastFoodSource = foodResult.source;

    if (foodResult.value !== null && foodResult.value > 0) {
      state.awaitingFoodReset = false;
    }
    if (!state.running) return false;
    if (state.pending) {
      verifyPending(now, foodResult);
      return false;
    }
    if (foodResult.value === null) {
      state.lastError = foodResult.reason;
      return false;
    }
    state.lastError = null;
    if (foodResult.value !== 0 || state.awaitingFoodReset) return false;
    if (now - state.lastAttemptAt < config.retryMs) return false;

    const button = findFoodHotbar();
    if (!button) {
      stop({ reason: `No se encontró Use Item/Eat en F${config.eatHotbarSlot}.` });
      return false;
    }
    const countBefore = itemCount(button);
    if (countBefore === 0) {
      stop({ reason: `Se terminó la comida de F${config.eatHotbarSlot}.` });
      return false;
    }
    state.pending = {
      at: now, slot: Number(config.eatHotbarSlot),
      foodBefore: foodResult.value, countBefore,
    };
    state.lastAttemptAt = now;
    try {
      button.click();
      return true;
    } catch (error) {
      state.pending = null;
      stop({ reason: `Error al usar comida: ${String(error)}` });
      return false;
    }
  }

  function tick() {
    if (!state.running) return;
    try { check(); }
    catch (error) { stop({ reason: `Error Auto Eat: ${String(error)}` }); }
    if (state.running) state.timerId = window.setTimeout(tick, config.tickMs);
  }

  function updateConfig(next = {}) {
    const patch = { ...next };
    if (Object.prototype.hasOwnProperty.call(patch, "eatHotbarSlot")) {
      const slot = Number(patch.eatHotbarSlot);
      patch.eatHotbarSlot = Number.isInteger(slot) && slot >= 1 && slot <= 12 ? slot : config.eatHotbarSlot;
    }
    for (const [key, min, max] of [["tickMs", 500, 5000], ["confirmMs", 800, 10000], ["retryMs", 2000, 60000], ["maxFailedAttempts", 1, 10]]) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        const n = Number(patch[key]);
        patch[key] = Number.isFinite(n) ? Math.round(Math.max(min, Math.min(max,n))) : config[key];
      }
    }
    if (Object.prototype.hasOwnProperty.call(patch, "enabled")) patch.enabled = !!patch.enabled;
    delete patch.eatIntervalMs; // Intervalo obsoleto: solo se come cuando Food = 0.
    Object.assign(config, patch);
    save();
    return { ...config };
  }

  function start(overrides = {}) {
    if (state.running) return false;
    updateConfig({ ...overrides, enabled: true });
    if (!findFoodHotbar()) {
      config.enabled = false;
      save();
      state.lastError = `Asigna comida a F${config.eatHotbarSlot} como Use Item.`;
      return false;
    }
    state.running = true;
    state.lastError = null;
    state.failedAttempts = 0;
    state.awaitingFoodReset = false;
    state.lastAttemptAt = 0;
    tick();
    return true;
  }

  function inspectFood() {
    return { ...readFood(), candidates: foodCandidates().slice(0, 15) };
  }

  function inspectHotbarSlot(slot = config.eatHotbarSlot) {
    const key = "F" + slot;
    return [...document.querySelectorAll(".hotbar-item")]
      .filter(node => visible(node) && node.querySelector(".hotbar-key")?.textContent?.trim() === key)
      .map(node => ({ key, title: node.getAttribute("title"), count: itemCount(node) }));
  }

  function status() {
    const current = readFood();
    return {
      running: state.running,
      config: { ...config },
      food: current.value,
      foodRaw: current.raw,
      foodSource: current.source,
      waitingForFoodReset: state.awaitingFoodReset,
      lastAction: state.lastAction,
      lastAttemptAt: state.lastAttemptAt,
      lastError: state.lastError,
      failedAttempts: state.failedAttempts,
    };
  }

  if (bot.eat?.status?.().running) bot.eat.stop();
  bot.eat = { start, stop, status, updateConfig, check, inspectFood, inspectHotbarSlot, readFood, config };
  if (typeof bot.addCleanup === "function") bot.addCleanup(() => stop({ persistEnabled: false }));
  if (config.enabled) start();
  return bot.eat;
};
window.__minibiaCopilotBundle.installEatModule = window.__minibiaCopilotBundle.installAutoEatModule;
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installTalkModule = function installTalkModule(bot) {
  const configStorageKey = "minibiaCopilot.talk.config";
  const legacyDefaultModels = ["gemini-3-pro-preview", "gemini-2.0-flash"];
  const defaultModel = "gemini-2.5-flash-lite";
  const defaultSystemPrompt =
    "You are a normal Tibia MMORPG player chatting in Minibia in live in-game chat. Every reply must sound like Tibia player chat: casual, brief, informal, fully lowercase, and natural for a real player typing quickly. Use plain text only. Keep it under 90 characters and under 12 words. Prefer short Tibia-style phrasing, light slang, abbreviations, and simple punctuation when natural. Avoid polished grammar, title case, or assistant-like wording. Write like someone typing mid-hunt or while afk for a sec. Never say you are a bot or AI.";
  const defaultGreetingPrompt =
    "Respond to greetings like a Tibia MMORPG player in chat. Be short, casual, friendly, and in-character for fast Tibia-style game chat. Use lowercase. One sentence only. Plain text only.";
  const defaultQuestionPrompt =
    "Respond to questions like a Tibia MMORPG player in chat, but stay vague and noncommittal. Keep it brief, casual, and a little evasive. Use lowercase and do not explain much. One short sentence only. Plain text only. If asked whether you are a bot, reply with no.";
  const defaultStatementPrompt =
    "Respond to statements like a Tibia MMORPG player in chat. Keep it short, casual, reactive, and natural for live Tibia-style game chat. Use lowercase. One sentence only. Plain text only.";
  const minPollMs = 1000;
  const maxMessageAgeMs = 2 * 60 * 1000;
  const state = {
    running: false,
    pending: false,
    timerId: null,
    lastReplyAt: 0,
    seenKeys: [],
    seenSignatures: [],
  };
  const greetingReplies = ["yo", "sup", "hey", "hiya", "yo lol"];
  const agreeReplies = ["true", "fr", "based", "ya", "real"];
  const vagueQuestionReplies = ["maybe", "not sure", "hard to say", "could be"];
  const denyBotReplies = ["no", "nope", "nah"];

  const config = Object.assign(
    {
      enabled: false,
      apiKey: "",
      model: defaultModel,
      pollMs: minPollMs,
      replyCooldownMs: 1500,
      systemPrompt: defaultSystemPrompt,
      greetingPrompt: defaultGreetingPrompt,
      questionPrompt: defaultQuestionPrompt,
      statementPrompt: defaultStatementPrompt,
    },
    bot.storage.get(configStorageKey, {})
  );

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function normalizeText(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function sanitizeConfig() {
    config.apiKey = String(config.apiKey || "").trim();
    config.model = String(config.model || defaultModel).trim() || defaultModel;
    if (legacyDefaultModels.includes(config.model)) {
      config.model = defaultModel;
    }
    config.pollMs = Math.max(minPollMs, Number(config.pollMs) || minPollMs);
    config.replyCooldownMs = Math.max(0, Number(config.replyCooldownMs) || 1500);
    config.systemPrompt = String(config.systemPrompt || defaultSystemPrompt).trim() || defaultSystemPrompt;
    config.greetingPrompt = String(config.greetingPrompt || defaultGreetingPrompt).trim() || defaultGreetingPrompt;
    config.questionPrompt = String(config.questionPrompt || defaultQuestionPrompt).trim() || defaultQuestionPrompt;
    config.statementPrompt = String(config.statementPrompt || defaultStatementPrompt).trim() || defaultStatementPrompt;
  }

  function trimSeen() {
    const maxSeenEntries = 200;
    if (state.seenKeys.length > maxSeenEntries) {
      state.seenKeys = state.seenKeys.slice(-maxSeenEntries);
    }

    if (state.seenSignatures.length > maxSeenEntries) {
      state.seenSignatures = state.seenSignatures.slice(-maxSeenEntries);
    }
  }

  function getSelfNames() {
    return new Set(
      ["you", bot.getPlayerName?.(), window.gameClient?.player?.name, window.gameClient?.player?.state?.name]
        .map((name) => normalizeText(name))
        .filter(Boolean)
    );
  }

  function extractSenderFromMessage(message) {
    const text = String(message || "").trim();
    if (!text) {
      return { sender: null, body: "" };
    }

    const patterns = [
      /^\[[^\]]+\]\s*([^:\n]{2,40}):\s+(.+)$/i,
      /^([^:\n]{2,40}):\s+(.+)$/i,
      /^([^:\n]{2,40})\s+says:\s+(.+)$/i,
      /^From\s+([^:\n]{2,40}):\s+(.+)$/i,
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        return {
          sender: String(match[1] || "").trim() || null,
          body: String(match[2] || "").trim(),
        };
      }
    }

    return { sender: null, body: text };
  }

  function getRawChatEntries() {
    return (window.gameClient?.interface?.channelManager?.channels || []).flatMap((channel) =>
      (channel?.__contents || []).map((entry, index) => ({
        channelName: channel?.name || null,
        entry,
        index,
      }))
    );
  }

  function toChatMessage(rawEntry) {
    const entry = rawEntry?.entry || {};
    const rawMessage = String(entry?.message || entry?.text || "").trim();
    const parsed = extractSenderFromMessage(rawMessage);
    const sender =
      String(entry?.author || entry?.sender || entry?.name || parsed.sender || "").trim() || null;
    const body = String(entry?.text || parsed.body || rawMessage).trim();
    const time = entry?.__time || entry?.time || null;
    const senderType = entry?.type;
    const key = [
      rawEntry?.channelName || "",
      time || "",
      sender || "",
      rawMessage || "",
      rawEntry?.index || 0,
    ].join("|");

    return {
      key,
      channelName: rawEntry?.channelName || null,
      sender,
      body,
      rawMessage,
      time,
      senderType,
    };
  }

  function getChatMessages() {
    return getRawChatEntries().map(toChatMessage).filter((message) => message.body);
  }

  function getMessageTimestamp(message) {
    const rawTime = message?.time;
    if (typeof rawTime === "number" && Number.isFinite(rawTime)) {
      return rawTime < 1e12 ? rawTime * 1000 : rawTime;
    }

    if (rawTime instanceof Date) {
      return rawTime.getTime();
    }

    const parsed = Date.parse(String(rawTime || ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function getMessageSignature(message) {
    return [
      normalizeText(message?.channelName),
      normalizeText(message?.sender),
      normalizeText(message?.body || message?.rawMessage),
      String(getMessageTimestamp(message) || ""),
    ].join("|");
  }

  function hasSeenMessage(message) {
    return state.seenKeys.includes(message?.key) || state.seenSignatures.includes(getMessageSignature(message));
  }

  function rememberSeenMessage(message) {
    if (!message) {
      return;
    }

    if (message.key && !state.seenKeys.includes(message.key)) {
      state.seenKeys.push(message.key);
    }

    const signature = getMessageSignature(message);
    if (signature && !state.seenSignatures.includes(signature)) {
      state.seenSignatures.push(signature);
    }

    trimSeen();
  }

  function rememberSeenMessages(messages) {
    messages.forEach((message) => rememberSeenMessage(message));
  }

  function isSelfMessage(message) {
    if (getSelfNames().has(normalizeText(message?.sender))) {
      return true;
    }

    return [message?.body, message?.rawMessage].some((text) => bot.isRecentSentChat?.(text, 20000));
  }

  function isTrustedSender(message) {
    const senderName = normalizeText(message?.sender);
    if (!senderName) {
      return false;
    }

    const trustedNames = bot.panic?.getTrustedNames?.() || [];
    return trustedNames.includes(senderName);
  }

  function isNpcMessage(message) {
    const npcType = window.CONST?.TYPES?.NPC;
    return npcType != null && message?.senderType === npcType;
  }

  function isWithinVisibleRange(me, pos) {
    if (!me || !pos) {
      return false;
    }

    const dx = Math.abs(pos.x - me.x);
    const dy = Math.abs(pos.y - me.y);
    return dx <= 8 && dy <= 6;
  }

  function isSenderVisiblePlayer(message) {
    const me = bot.getPlayerPosition?.();
    const myId = window.gameClient?.player?.id;
    const senderName = normalizeText(message?.sender);
    const playerType = window.CONST?.TYPES?.PLAYER;

    if (!me || !senderName || playerType == null) {
      return false;
    }

    return Object.values(window.gameClient?.world?.activeCreatures || {}).some((creature) => {
      if (!creature) {
        return false;
      }

      if (creature.id === myId || creature.type !== playerType) {
        return false;
      }

      if (normalizeText(creature.name) !== senderName) {
        return false;
      }

      return isWithinVisibleRange(me, creature.__position);
    });
  }

  function getDefaultMessages() {
    return getChatMessages().filter((message) => message.channelName === "Default");
  }

  function getNewestPendingMessage() {
    const pendingMessages = getDefaultMessages().filter((message) => {
      if (!message?.body || !message?.key) {
        return false;
      }

      if (hasSeenMessage(message)) {
        return false;
      }

      if (!message.sender || isSelfMessage(message) || isNpcMessage(message) || isTrustedSender(message)) {
        rememberSeenMessage(message);
        return false;
      }

      const timestamp = getMessageTimestamp(message);
      if (timestamp && Date.now() - timestamp > maxMessageAgeMs) {
        rememberSeenMessage(message);
        return false;
      }

      return true;
    });

    if (!pendingMessages.length) {
      return null;
    }

    return {
      targetMessage: pendingMessages[pendingMessages.length - 1],
      pendingMessages,
    };
  }

  function buildClassifierPrompt(targetMessage, contextMessages) {
    const transcript = contextMessages
      .map((message) => `${message.sender || "player"}: ${message.body}`)
      .join("\n");

    return [
      "Channel: Default",
      "Recent chat:",
      transcript || "(none)",
      "",
      `Last message from ${targetMessage.sender}: ${targetMessage.body}`,
      "Classify the last message as exactly one label:",
      "greeting",
      "question",
      "statement",
      "Reply with the label only.",
    ].join("\n");
  }

  function getTypePrompt(messageType) {
    if (messageType === "greeting") {
      return config.greetingPrompt;
    }

    if (messageType === "question") {
      return config.questionPrompt;
    }

    return config.statementPrompt;
  }

  function buildReplyPrompt(targetMessage, contextMessages, messageType) {
    const transcript = contextMessages
      .map((message) => `${message.sender || "player"}: ${message.body}`)
      .join("\n");

    return [
      config.systemPrompt,
      getTypePrompt(messageType),
      "",
      "Channel: Default",
      `Message type: ${messageType}`,
      "Recent chat:",
      transcript || "(none)",
      "",
      `Last message from ${targetMessage.sender}: ${targetMessage.body}`,
      "Reply with one short sentence only.",
      "Avoid repeating the same wording again and again.",
      "Reply text only:",
    ].join("\n");
  }

  async function generateText(prompt, generationConfig = {}) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": config.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: Object.assign(
            {
              temperature: 0.9,
              topP: 0.95,
              maxOutputTokens: 40,
            },
            generationConfig
          ),
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gemini request failed (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    return (
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => String(part?.text || ""))
        .join(" ")
        .trim() || ""
    );
  }

  async function classifyMessageType(targetMessage, contextMessages) {
    const rawType = normalizeText(
      await generateText(buildClassifierPrompt(targetMessage, contextMessages), {
        temperature: 0.1,
        topP: 0.8,
        maxOutputTokens: 8,
      })
    );

    if (rawType === "greeting" || rawType === "question" || rawType === "statement") {
      return rawType;
    }

    if (isGreeting(targetMessage?.body)) {
      return "greeting";
    }

    if (/\?/.test(String(targetMessage?.body || ""))) {
      return "question";
    }

    return "statement";
  }

  function sanitizeReply(text) {
    const singleLine = String(text || "")
      .replace(/\s+/g, " ")
      .replace(/^["'`]+|["'`]+$/g, "")
      .trim();

    if (!singleLine) {
      return "";
    }

    const firstSentence = singleLine.split(/(?<=[.!?])\s+/)[0] || singleLine;
    const trimmed = firstSentence.slice(0, 90).trim();
    if (!trimmed) {
      return "";
    }

    if (trimmed === "?") {
      return bot.isRecentSentChat?.("?", 20000) ? "" : "?";
    }

    const styled = trimmed
      .toLowerCase()
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/\bi am\b/g, "im")
      .replace(/\byou are\b/g, "youre")
      .replace(/\bdo not\b/g, "dont")
      .replace(/\bcannot\b/g, "cant")
      .replace(/\bgoing to\b/g, "gonna")
      .replace(/\bwant to\b/g, "wanna")
      .replace(/\s+([,.!?])/g, "$1")
      .replace(/([!?.,]){2,}/g, "$1")
      .trim();

    const normalized = normalizeText(styled);
    if (!normalized || /^[^a-z0-9]+$/i.test(styled)) {
      return "";
    }

    if (/\b(bot|ai|assistant|language model|automation|script)\b/i.test(styled)) {
      return "";
    }

    if (bot.isRecentSentChat?.(styled, 20000)) {
      return "";
    }

    return styled;
  }

  function pickUnusedReply(replies, withinMs = 30000, fallback = "?") {
    for (const reply of replies) {
      if (!bot.isRecentSentChat?.(reply, withinMs)) {
        return reply;
      }
    }

    return fallback;
  }

  function isGreeting(text) {
    return /^(hi|hey|yo|sup|howdy|hello|hiya)\b/i.test(String(text || "").trim());
  }

  function isBotQuestion(text) {
    return /\b(are you|u)\b.*\bbot\b|\bbot\b.*\?|\bare you a bot\b/i.test(String(text || ""));
  }

  function isSimpleReaction(text) {
    return /^(based|true|real|lol|lmao|xd|nice|ok|kk|k)\b[!.?]*$/i.test(String(text || "").trim());
  }

  function pickFallbackReply(targetMessage, messageType) {
    const messageText = String(targetMessage?.body || "").trim();

    if (isBotQuestion(messageText)) {
      return pickUnusedReply(denyBotReplies, 30000, "no");
    }

    if (messageType === "greeting" || isGreeting(messageText)) {
      return pickUnusedReply(greetingReplies, 15000, "yo");
    }

    if (isSimpleReaction(messageText)) {
      return pickUnusedReply(agreeReplies, 15000, "true");
    }

    if (messageType === "question" || /\?$/.test(messageText)) {
      return pickUnusedReply(vagueQuestionReplies, 20000, "maybe");
    }

    return pickUnusedReply(["lol", "maybe", "ya", "true", "kinda"], 30000, "lol");
  }

  async function maybeRespond() {
    if (!state.running || state.pending || !config.enabled || !config.apiKey) {
      return false;
    }

    if (Date.now() - state.lastReplyAt < config.replyCooldownMs) {
      return false;
    }

    const pending = getNewestPendingMessage();
    if (!pending?.targetMessage) {
      return false;
    }

    state.pending = true;

    try {
      const contextMessages = getDefaultMessages().slice(-6);
      if (!isSenderVisiblePlayer(pending.targetMessage)) {
        rememberSeenMessages(pending.pendingMessages);
        bot.log("talk skipped reply", {
          sender: pending.targetMessage.sender,
          message: pending.targetMessage.body,
          reason: "sender-not-visible",
        });
        return false;
      }

      const messageType = await classifyMessageType(pending.targetMessage, contextMessages);
      const rawReply = isBotQuestion(pending.targetMessage.body)
        ? "no"
        : await generateText(buildReplyPrompt(pending.targetMessage, contextMessages, messageType));
      const reply = sanitizeReply(rawReply) || pickFallbackReply(pending.targetMessage, messageType);

      rememberSeenMessages(pending.pendingMessages);

      if (!reply) {
        bot.log("talk skipped reply", {
          sender: pending.targetMessage.sender,
          message: pending.targetMessage.body,
          messageType,
          rawReply,
        });
        return false;
      }

      const sent = bot.sendChat(reply);
      if (sent) {
        state.lastReplyAt = Date.now();
        bot.log("talk replied", {
          sender: pending.targetMessage.sender,
          message: pending.targetMessage.body,
          messageType,
          reply,
        });
      }

      return sent;
    } finally {
      state.pending = false;
    }
  }

  function scheduleNextTick() {
    if (!state.running) {
      return;
    }

    state.timerId = window.setTimeout(async () => {
      try {
        await maybeRespond();
      } catch (error) {
        bot.log("talk request failed", error?.message || error);
      }

      scheduleNextTick();
    }, config.pollMs);
  }

  function seedSeenMessages() {
    rememberSeenMessages(getDefaultMessages());
  }

  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    sanitizeConfig();
    persistConfig();

    if (!config.apiKey) {
      bot.log("talk module requires a Gemini API key");
      return false;
    }

    if (state.running) {
      return false;
    }

    state.running = true;
    seedSeenMessages();
    bot.log("talk module started", {
      model: config.model,
      channel: "Default",
    });
    scheduleNextTick();
    return true;
  }

  function stop(options = {}) {
    const shouldPersistEnabled = options.persistEnabled !== false;
    state.running = false;

    if (shouldPersistEnabled) {
      config.enabled = false;
      persistConfig();
    }

    if (state.timerId != null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    return true;
  }

  function status() {
    return {
      running: state.running,
      pending: state.pending,
      lastReplyAt: state.lastReplyAt,
      config: {
        ...config,
        apiKey: config.apiKey ? "***configured***" : "",
      },
    };
  }

  function updateConfig(nextConfig = {}) {
    Object.assign(config, nextConfig);
    sanitizeConfig();
    persistConfig();
    return status().config;
  }

  sanitizeConfig();

  if (config.enabled && config.apiKey) {
    start();
  }

  bot.talk = {
    start,
    stop,
    status,
    updateConfig,
    getChatMessages,
    config,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installMagicWallModule = function installMagicWallModule(bot) {
  const configStorageKey = "minibiaCopilot.magicWall.config";
  const overlayRootId = "minibia-copilot-magic-wall-overlay";
  const overlayStyleId = "minibia-copilot-magic-wall-overlay-style";

  const defaultPatternSpecs = [
    { name: "magic wall", durationMs: 20000, color: "#7ec8ff" },
    { name: "wild growth", durationMs: 30000, color: "#9be38c" },
  ];

  const state = {
    enabled: false,
    rafId: null,
    overlayTimerId: null,
    timers: new Map(),
    patches: null,
    alarmedFor: new Set(),
    installRetryTimerId: null,
    debugSeen: [],
  };

  const config = Object.assign(
    {
      enabled: false,
      patternSpecs: defaultPatternSpecs.map((spec) => ({ ...spec })),
      audioOnExpiry: false,
      audioLeadMs: 3000,
      flashLeadMs: 3000,
      showFloorChanges: false,
      debugLogItems: false,
    },
    bot.storage.get(configStorageKey, {})
  );

  if (!Array.isArray(config.patternSpecs) || !config.patternSpecs.length) {
    config.patternSpecs = defaultPatternSpecs.map((spec) => ({ ...spec }));
  }

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function normalizeItemName(value) {
    return String(value || "").trim().toLowerCase();
  }

  function getItemName(item) {
    if (!item) return "";
    const gc = window.gameClient || {};
    const id = item.id;
    const candidates = [];
    if (id != null) {
      const fromCid = gc.itemDefinitionsByCid?.[id];
      const fromSid = gc.itemDefinitionsBySid?.[id];
      const fromGeneric = gc.itemDefinitions?.[id];
      candidates.push(
        fromCid?.properties?.name,
        fromCid?.name,
        fromSid?.properties?.name,
        fromSid?.name,
        fromGeneric?.properties?.name,
        fromGeneric?.name
      );
    }
    candidates.push(item.name, item.properties?.name);
    for (const candidate of candidates) {
      if (candidate) return normalizeItemName(candidate);
    }
    return "";
  }

  function matchPatternSpec(itemName) {
    if (!itemName) return null;
    for (const spec of config.patternSpecs) {
      const needle = normalizeItemName(spec?.name);
      if (needle && itemName.includes(needle)) {
        return spec;
      }
    }
    return null;
  }

  function getTilePosition(tile) {
    const candidate =
      tile?.__position ||
      tile?.position ||
      (typeof tile?.getPosition === "function" ? tile.getPosition() : null);
    if (!candidate) return null;
    const x = Number(candidate.x);
    const y = Number(candidate.y);
    const z = Number(candidate.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return null;
    }
    return { x: Math.trunc(x), y: Math.trunc(y), z: Math.trunc(z) };
  }

  function positionKey(position) {
    return position ? `${position.x},${position.y},${position.z}` : null;
  }

  function recordTimer(position, item, spec, now = Date.now()) {
    const key = positionKey(position);
    if (!key || !spec) return;

    const existing = state.timers.get(key);
    const durationMs = Math.max(1000, Math.trunc(Number(spec.durationMs) || 20000));
    if (existing && existing.expiresAt > now) {
      existing.startedAt = now;
      existing.expiresAt = now + durationMs;
      existing.spec = spec;
      existing.itemId = item?.id ?? existing.itemId;
      bot.log("magic wall timer refreshed", { position, durationMs });
      try { render(); } catch (error) {
        console.error("[minibia-copilot] magic-wall render failed", error);
      }
      return;
    }

    state.timers.set(key, {
      position,
      itemId: item?.id ?? null,
      itemName: getItemName(item),
      spec,
      startedAt: now,
      expiresAt: now + durationMs,
    });
    state.alarmedFor.delete(key);
    bot.log("magic wall timer started", { position, durationMs, itemName: getItemName(item) });
    try { render(); } catch (error) {
      console.error("[minibia-copilot] magic-wall render failed", error);
    }
  }

  function clearExpired(now = Date.now()) {
    for (const [key, entry] of state.timers) {
      if (entry.expiresAt <= now) {
        state.timers.delete(key);
        state.alarmedFor.delete(key);
      }
    }
  }

  function handleAddItem(position, item) {
    if (!config.enabled || !position || !item) return;
    const itemName = getItemName(item);

    if (config.debugLogItems) {
      const entry = { id: item.id, name: itemName, position: getTilePosition({ __position: position }) };
      state.debugSeen.push(entry);
      if (state.debugSeen.length > 50) state.debugSeen.shift();
      console.log("[minibia-copilot] magic-wall item added", entry);
    }

    const spec = matchPatternSpec(itemName);
    if (!spec) return;
    const normalized = getTilePosition({ __position: position });
    if (!normalized) return;
    recordTimer(normalized, item, spec);
  }

  function handleRemovedTile(tile, index) {
    if (!state.timers.size) return;
    const tilePosition = getTilePosition(tile);
    const key = positionKey(tilePosition);
    if (!key || !state.timers.has(key)) return;
    const items = Array.isArray(tile?.items) ? tile.items : [];
    const remaining = items.filter((_, itemIndex) => itemIndex !== index);
    const stillThere = remaining.some((item) => !!matchPatternSpec(getItemName(item)));
    if (!stillThere) {
      state.timers.delete(key);
      state.alarmedFor.delete(key);
    }
  }

  function getWorldPrototype() {
    try {
      if (typeof World !== "undefined" && World?.prototype) return World.prototype;
    } catch (error) {}
    const world = window.gameClient?.world;
    if (world) return Object.getPrototypeOf(world);
    return null;
  }

  function getTilePrototype() {
    try {
      if (typeof Tile !== "undefined" && Tile?.prototype) return Tile.prototype;
    } catch (error) {}
    const chunks = window.gameClient?.world?.chunks || [];
    for (const chunk of chunks) {
      const tiles = chunk?.tiles;
      if (Array.isArray(tiles)) {
        for (const tile of tiles) {
          if (tile) return Object.getPrototypeOf(tile);
        }
      }
    }
    return null;
  }

  function installPatches() {
    if (state.patches) return true;

    const WorldProto = getWorldPrototype();
    const TileProto = getTilePrototype();
    if (!WorldProto || !TileProto || typeof WorldProto.addItem !== "function" || typeof TileProto.removeItem !== "function") {
      return false;
    }

    const originalAddItem = WorldProto.addItem;
    const originalRemoveItem = TileProto.removeItem;

    WorldProto.addItem = function patchedAddItem(position, item, slot) {
      const result = originalAddItem.call(this, position, item, slot);
      try {
        handleAddItem(position, item);
      } catch (error) {
        console.error("[minibia-copilot] magic-wall addItem hook failed", error);
      }
      return result;
    };

    TileProto.removeItem = function patchedRemoveItem(index, count) {
      let resolvedIndex = index;
      if (resolvedIndex === 0xFF) {
        resolvedIndex = Array.isArray(this.items) ? this.items.length - 1 : -1;
      }
      try {
        handleRemovedTile(this, resolvedIndex);
      } catch (error) {
        console.error("[minibia-copilot] magic-wall removeItem hook failed", error);
      }
      return originalRemoveItem.call(this, index, count);
    };

    state.patches = {
      WorldProto,
      originalAddItem,
      TileProto,
      originalRemoveItem,
    };
    bot.log("magic wall hooks installed");
    return true;
  }

  function stopInstallRetry() {
    if (state.installRetryTimerId != null) {
      window.clearInterval(state.installRetryTimerId);
      state.installRetryTimerId = null;
    }
  }

  function tryInstallWithRetry() {
    if (installPatches()) return;
    bot.log("magic wall: world not ready, retrying every 1s");
    stopInstallRetry();
    state.installRetryTimerId = window.setInterval(() => {
      if (!state.enabled) {
        stopInstallRetry();
        return;
      }
      if (installPatches()) {
        stopInstallRetry();
      }
    }, 1000);
  }

  function uninstallPatches() {
    stopInstallRetry();
    if (!state.patches) return;
    const { WorldProto, originalAddItem, TileProto, originalRemoveItem } = state.patches;
    if (WorldProto.addItem !== originalAddItem) WorldProto.addItem = originalAddItem;
    if (TileProto.removeItem !== originalRemoveItem) TileProto.removeItem = originalRemoveItem;
    state.patches = null;
  }

  function ensureOverlayStyle() {
    if (document.getElementById(overlayStyleId)) return;
    const style = document.createElement("style");
    style.id = overlayStyleId;
    style.textContent = `
      #${overlayRootId} {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 2147483646;
      }
      #${overlayRootId} canvas {
        position: fixed;
        pointer-events: none;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureOverlayRoot() {
    let root = document.getElementById(overlayRootId);
    if (root) return root;
    root = document.createElement("div");
    root.id = overlayRootId;
    root.innerHTML = '<canvas></canvas>';
    document.body.appendChild(root);
    return root;
  }

  function destroyOverlay() {
    document.getElementById(overlayRootId)?.remove();
    document.getElementById(overlayStyleId)?.remove();
  }

  function getGameViewport() {
    const canvas = window.gameClient?.renderer?.screen?.canvas;
    if (!(canvas instanceof HTMLCanvasElement)) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return { canvas, rect };
  }

  function getScalingVector() {
    const scaling = window.gameClient?.interface?.getSpriteScalingVector?.();
    if (scaling && Number.isFinite(scaling.x) && Number.isFinite(scaling.y) && scaling.x > 0 && scaling.y > 0) {
      return { x: scaling.x, y: scaling.y };
    }
    return { x: 32, y: 32 };
  }

  function getPlayerMoveOffset() {
    const offset = window.gameClient?.player?.getMoveOffset?.();
    if (offset && Number.isFinite(offset.x) && Number.isFinite(offset.y)) {
      return { x: offset.x, y: offset.y };
    }
    return { x: 0, y: 0 };
  }

  function worldToCanvasTile(position, playerPosition, moveOffset) {
    const tileX = 7 + moveOffset.x + (position.x - playerPosition.x);
    const tileY = 5 + moveOffset.y + (position.y - playerPosition.y);
    return { tileX, tileY };
  }

  function render() {
    const root = ensureOverlayRoot();
    const canvas = root.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return;

    const viewport = getGameViewport();
    const playerPosition = window.gameClient?.player?.getPosition?.();

    if (!viewport || !playerPosition || !state.timers.size) {
      if (canvas.width !== 0) {
        canvas.width = 0;
        canvas.height = 0;
      }
      return;
    }

    const rect = viewport.rect;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    canvas.style.left = `${Math.round(rect.left)}px`;
    canvas.style.top = `${Math.round(rect.top)}px`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const context = canvas.getContext("2d");
    if (!context) return;

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);

    const scaling = getScalingVector();
    const moveOffset = getPlayerMoveOffset();
    const now = Date.now();
    const tilePixelWidth = Math.max(1, scaling.x);
    const tilePixelHeight = Math.max(1, scaling.y);
    const fontSize = Math.max(10, Math.round(tilePixelHeight * 0.45));

    context.save();
    context.font = `bold ${fontSize}px Verdana, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineWidth = 3;

    for (const entry of state.timers.values()) {
      if (entry.position.z !== playerPosition.z && !config.showFloorChanges) continue;

      const { tileX, tileY } = worldToCanvasTile(entry.position, playerPosition, moveOffset);
      if (tileX < -1 || tileX > 16 || tileY < -1 || tileY > 12) continue;

      const cx = (tileX + 0.5) * tilePixelWidth;
      const cy = (tileY + 0.5) * tilePixelHeight;
      if (cx < -tilePixelWidth || cx > width + tilePixelWidth) continue;
      if (cy < -tilePixelHeight || cy > height + tilePixelHeight) continue;

      const remainingMs = Math.max(0, entry.expiresAt - now);
      const secondsLeft = Math.ceil(remainingMs / 1000);
      const isExpiring = remainingMs <= Math.max(0, Number(config.flashLeadMs) || 0);
      const flashOn = isExpiring && Math.floor(now / 250) % 2 === 0;
      const color = isExpiring && flashOn ? "#ff4d4d" : (entry.spec?.color || "#7ec8ff");

      const radius = Math.max(10, Math.round(tilePixelHeight * 0.4));
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.fillStyle = "rgba(0, 0, 0, 0.6)";
      context.fill();
      context.strokeStyle = color;
      context.stroke();

      context.fillStyle = color;
      context.fillText(String(secondsLeft), cx, cy);
    }

    context.restore();

    if (config.audioOnExpiry && Number.isFinite(config.audioLeadMs)) {
      for (const [key, entry] of state.timers) {
        const lead = Math.max(0, Number(config.audioLeadMs) || 0);
        if (entry.expiresAt - now <= lead && !state.alarmedFor.has(key)) {
          state.alarmedFor.add(key);
          bot.playAlarm?.();
        }
      }
    }
  }

  function tickOverlay() {
    try {
      clearExpired();
      render();
    } catch (error) {
      console.error("[minibia-copilot] magic-wall render failed", error);
    }
  }

  function startOverlay() {
    if (state.overlayTimerId != null) return;
    ensureOverlayStyle();
    tickOverlay();
    state.overlayTimerId = window.setInterval(tickOverlay, 200);
  }

  function stopOverlay() {
    if (state.overlayTimerId != null) {
      window.clearInterval(state.overlayTimerId);
      state.overlayTimerId = null;
    }
    destroyOverlay();
  }

  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    persistConfig();
    if (state.enabled) {
      bot.log("magic wall timer already running");
      return false;
    }
    state.enabled = true;
    tryInstallWithRetry();
    startOverlay();
    bot.log("magic wall timer started", { patternSpecs: config.patternSpecs });
    return true;
  }

  function stop(options = {}) {
    const persistEnabled = options.persistEnabled !== false;
    state.enabled = false;
    stopOverlay();
    uninstallPatches();
    state.timers.clear();
    state.alarmedFor.clear();
    if (persistEnabled) {
      config.enabled = false;
      persistConfig();
    }
    bot.log("magic wall timer stopped");
    return true;
  }

  function clear() {
    state.timers.clear();
    state.alarmedFor.clear();
    return true;
  }

  function list() {
    const now = Date.now();
    return Array.from(state.timers.values()).map((entry) => ({
      position: { ...entry.position },
      itemId: entry.itemId,
      itemName: entry.itemName,
      remainingMs: Math.max(0, entry.expiresAt - now),
      expiresAt: entry.expiresAt,
      durationMs: entry.expiresAt - entry.startedAt,
      spec: entry.spec ? { ...entry.spec } : null,
    }));
  }

  function status() {
    return {
      running: state.enabled,
      hooksInstalled: !!state.patches,
      retryingInstall: state.installRetryTimerId != null,
      config: { ...config },
      timers: list(),
      recentItemsSeen: state.debugSeen.slice(-10),
    };
  }

  function debugEnable(on = true) {
    config.debugLogItems = !!on;
    persistConfig();
    bot.log("magic wall debug logging " + (on ? "ON" : "OFF"));
    return on;
  }

  function debugOverlay() {
    ensureOverlayStyle();
    const root = ensureOverlayRoot();
    const canvas = root.querySelector("canvas");
    const viewport = getGameViewport();
    const playerPosition = window.gameClient?.player?.getPosition?.();
    const diagnostic = {
      rootInDom: !!document.getElementById(overlayRootId),
      canvasInDom: !!canvas,
      viewportFound: !!viewport,
      gameCanvasFound: !!window.gameClient?.renderer?.screen?.canvas,
      gameCanvasRect: viewport ? {
        left: viewport.rect.left,
        top: viewport.rect.top,
        width: viewport.rect.width,
        height: viewport.rect.height,
      } : null,
      gameCanvasInternal: viewport ? {
        width: viewport.canvas.width,
        height: viewport.canvas.height,
      } : null,
      scaling: getScalingVector(),
      moveOffset: getPlayerMoveOffset(),
      playerPosition,
      overlayTimerRunning: state.overlayTimerId != null,
      hooksInstalled: !!state.patches,
      timersCount: state.timers.size,
    };
    console.log("[minibia-copilot] magic-wall debugOverlay", diagnostic);

    if (!canvas || !viewport) {
      console.warn("[minibia-copilot] magic-wall debugOverlay: cannot draw test pattern", { canvas, viewport });
      return diagnostic;
    }

    const rect = viewport.rect;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.left = `${Math.round(rect.left)}px`;
    canvas.style.top = `${Math.round(rect.top)}px`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const context = canvas.getContext("2d");
    if (!context) {
      console.warn("[minibia-copilot] magic-wall debugOverlay: 2d context unavailable");
      return diagnostic;
    }

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.fillStyle = "rgba(255, 0, 0, 0.4)";
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "#ffff00";
    context.lineWidth = 6;
    context.strokeRect(3, 3, width - 6, height - 6);
    context.fillStyle = "#ffffff";
    context.font = "bold 32px Verdana, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("MW OVERLAY OK", width / 2, height / 2);

    console.log("[minibia-copilot] magic-wall debugOverlay: red rectangle drawn. If you see it on the game viewport, the overlay works; the issue is detection or projection. Call minibiaCopilot.magicWall.clear() to remove.");
    return diagnostic;
  }

  function testTimer(durationSeconds = 20) {
    const playerPosition = window.gameClient?.player?.getPosition?.();
    if (!playerPosition) {
      bot.log("magic wall test: no player position");
      return false;
    }
    const normalized = getTilePosition({ __position: playerPosition });
    if (!normalized) return false;
    const seconds = Math.max(1, Math.trunc(Number(durationSeconds) || 20));
    const spec = { name: "test timer", durationMs: seconds * 1000, color: "#ffcf5a" };
    recordTimer(normalized, { id: 0, name: "test timer" }, spec);
    bot.log("magic wall test timer placed", { position: normalized, seconds });
    return true;
  }

  function updateConfig(nextConfig = {}) {
    if (Array.isArray(nextConfig.patternSpecs)) {
      nextConfig.patternSpecs = nextConfig.patternSpecs
        .map((spec) => spec && typeof spec === "object" ? { ...spec } : null)
        .filter(Boolean);
      if (!nextConfig.patternSpecs.length) {
        delete nextConfig.patternSpecs;
      }
    }
    Object.assign(config, nextConfig);
    persistConfig();
    bot.log("magic wall config updated", { ...config });
    return { ...config };
  }

  bot.addCleanup(() => {
    stopOverlay();
    uninstallPatches();
    state.timers.clear();
  });

  if (config.enabled) {
    start();
  }

  bot.magicWall = {
    start,
    stop,
    status,
    list,
    clear,
    updateConfig,
    debugEnable,
    debugOverlay,
    testTimer,
    config,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installHuntModule = function installHuntModule(bot) {
  const configStorageKey = "minibiaCopilot.hunt.config";

  const state = {
    enabled: false,
    pollTimerId: null,
    installRetryTimerId: null,
    patches: null,
    lastInfo: null,
    lastUpdatedAt: 0,
    suppressNextModalOpen: false,
  };

  const config = Object.assign(
    {
      autoPoll: false,
      pollIntervalMs: 10000,
      suppressModalOnRefresh: true,
    },
    bot.storage.get(configStorageKey, {})
  );

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function captureHuntInfo(info) {
    if (!info || typeof info !== "object") return;
    state.lastInfo = info;
    state.lastUpdatedAt = Date.now();
    try { bot.ui?.refreshHuntStatus?.(); } catch (error) {}
  }

  function getPacketReaderPrototype() {
    try {
      if (typeof PacketReader !== "undefined" && PacketReader?.prototype) {
        return PacketReader.prototype;
      }
    } catch (error) {}
    return null;
  }

  function getModalManager() {
    return window.gameClient?.interface?.modalManager || null;
  }

  function installPatches() {
    if (state.patches) return true;

    const reader = getPacketReaderPrototype();
    const mgr = getModalManager();
    if (!reader || typeof reader.readHuntInfo !== "function") return false;
    if (!mgr || typeof mgr.open !== "function") return false;

    const originalReadHuntInfo = reader.readHuntInfo;
    const originalOpen = mgr.open;

    reader.readHuntInfo = function patchedReadHuntInfo() {
      const result = originalReadHuntInfo.call(this);
      try {
        if (result) captureHuntInfo(result);
      } catch (error) {
        console.error("[minibia-copilot] hunt readHuntInfo hook failed", error);
      }
      return result;
    };

    mgr.open = function patchedOpen(key, data) {
      if (
        key === "hunt-info-modal" &&
        state.suppressNextModalOpen &&
        !this.isOpened?.()
      ) {
        state.suppressNextModalOpen = false;
        if (data) {
          try { captureHuntInfo(data); } catch (error) {}
        }
        return null;
      }
      return originalOpen.apply(this, arguments);
    };

    state.patches = {
      reader,
      originalReadHuntInfo,
      mgr,
      originalOpen,
    };
    bot.log("hunt analyzer hooks installed");
    return true;
  }

  function stopInstallRetry() {
    if (state.installRetryTimerId != null) {
      window.clearInterval(state.installRetryTimerId);
      state.installRetryTimerId = null;
    }
  }

  function tryInstallWithRetry() {
    if (installPatches()) return;
    bot.log("hunt analyzer: dependencies not ready, retrying");
    stopInstallRetry();
    state.installRetryTimerId = window.setInterval(() => {
      if (!state.enabled) {
        stopInstallRetry();
        return;
      }
      if (installPatches()) stopInstallRetry();
    }, 1000);
  }

  function uninstallPatches() {
    stopInstallRetry();
    if (!state.patches) return;
    const { reader, originalReadHuntInfo, mgr, originalOpen } = state.patches;
    if (reader.readHuntInfo !== originalReadHuntInfo) reader.readHuntInfo = originalReadHuntInfo;
    if (mgr.open !== originalOpen) mgr.open = originalOpen;
    state.patches = null;
  }

  function refresh(options = {}) {
    const suppress = options.suppressModal !== false && config.suppressModalOnRefresh;
    if (suppress) state.suppressNextModalOpen = true;
    const sent = bot.sendChat?.("/hunt");
    if (!sent && suppress) state.suppressNextModalOpen = false;
    return !!sent;
  }

  function sendCommand(command, options = {}) {
    const suppress = options.suppressModal !== false && config.suppressModalOnRefresh;
    if (suppress) state.suppressNextModalOpen = true;
    const sent = bot.sendChat?.(command);
    if (!sent && suppress) state.suppressNextModalOpen = false;
    return !!sent;
  }

  function startAutoPoll() {
    if (state.pollTimerId != null) return;
    state.pollTimerId = window.setInterval(() => {
      try {
        refresh();
      } catch (error) {
        bot.log("hunt auto-poll failed", error?.message || error);
      }
    }, Math.max(2000, Number(config.pollIntervalMs) || 10000));
  }

  function stopAutoPoll() {
    if (state.pollTimerId != null) {
      window.clearInterval(state.pollTimerId);
      state.pollTimerId = null;
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides);
    config.autoPoll = true;
    persistConfig();
    if (state.enabled) {
      bot.log("hunt analyzer already running");
      return false;
    }
    state.enabled = true;
    tryInstallWithRetry();
    if (config.autoPoll) {
      startAutoPoll();
      refresh();
    }
    bot.log("hunt analyzer started", { pollIntervalMs: config.pollIntervalMs });
    return true;
  }

  function stop(options = {}) {
    const persistEnabled = options.persistEnabled !== false;
    state.enabled = false;
    stopAutoPoll();
    uninstallPatches();
    if (persistEnabled) {
      config.autoPoll = false;
      persistConfig();
    }
    bot.log("hunt analyzer stopped");
    return true;
  }

  function status() {
    return {
      running: state.enabled,
      config: { ...config },
      hasInfo: !!state.lastInfo,
      lastUpdatedAt: state.lastUpdatedAt,
      lastInfo: state.lastInfo,
    };
  }

  function updateConfig(nextConfig = {}) {
    const wasAutoPoll = config.autoPoll;
    Object.assign(config, nextConfig);
    persistConfig();
    if (state.enabled) {
      if (config.autoPoll && !wasAutoPoll) {
        startAutoPoll();
      } else if (!config.autoPoll && wasAutoPoll) {
        stopAutoPoll();
      }
    }
    bot.log("hunt analyzer config updated", { ...config });
    return { ...config };
  }

  function startSession() {
    return sendCommand("/hunt start");
  }
  function stopSession() {
    return sendCommand("/hunt stop");
  }
  function pauseSession() {
    return sendCommand("/hunt pause");
  }
  function resumeSession() {
    return sendCommand("/hunt resume");
  }
  function resetSession() {
    return sendCommand("/hunt reset");
  }

  bot.addCleanup(() => {
    stopAutoPoll();
    uninstallPatches();
  });

  state.enabled = true;
  tryInstallWithRetry();
  if (config.autoPoll) {
    startAutoPoll();
  }

  bot.hunt = {
    start,
    stop,
    status,
    updateConfig,
    refresh,
    startSession,
    stopSession,
    pauseSession,
    resumeSession,
    resetSession,
    config,
    getLastInfo: () => state.lastInfo,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installAntiBotModule = function installAntiBotModule(bot) {
  const configStorageKey = "minibiaCopilot.antiBot.config";
  const noticeId = "minibia-antibot-notice";
  const checkRe = /(?:anti-?bot\s+rune\s+check|anti-?bot\s+verification\s+will\s+appear)(?:\s+in\s+(\d+)\s+seconds?)?/i;
  const passedRe = /verification passed/i;

  const config = Object.assign(
    { enabled: true, cooldownMs: 3000, noticeMaxMs: 90000, pollMs: 1000, debug: false },
    bot.storage.get(configStorageKey, {})
  );

  const state = {
    running: false,
    lastAlertAt: 0,
    lastSeconds: null,
    lastSource: null,
    debugLogged: 0,
  };

  let packetHook = null;       // { proto, original, wrapper }
  let cancelUnsub = null;
  let installTimer = null;
  let installAttempts = 0;
  let pollTimer = null;
  let noticeTimer = null;
  let audioCtx = null;
  let originalTitle = null;
  let titleTimer = null;
  const seen = new Set();
  const gestureEvents = ["pointerdown", "keydown"];

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  // ---------- Extracción de texto ----------
  function extractText(value, depth = 0) {
    if (value == null || depth > 2) return "";
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map((v) => extractText(v, depth + 1)).join(" ");
    if (typeof value === "object") {
      const direct = value.message ?? value.text ?? value.msg ?? value.content;
      if (direct != null) return extractText(direct, depth + 1);
      try {
        return JSON.stringify(value).slice(0, 2000);
      } catch (error) {
        return "";
      }
    }
    return "";
  }

  // ---------- Alarma ----------
  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      audioCtx = audioCtx || new Ctx();
      audioCtx.resume?.();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.value = 880;
      gain.gain.value = 0.2;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 1);
      return true;
    } catch (error) {
      return false;
    }
  }

  function raiseAlarm() {
    let played = false;
    try {
      played = !!bot.playAlarm?.();
    } catch (error) {
      console.error("[AntiBot] alarm error", error);
    }
    beep(); // respaldo siempre: si el audio principal fue bloqueado, esto avisa igual
    return played;
  }

  function unlockOnGesture() {
    try { bot.unlockAudio?.(); } catch (error) {}
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        audioCtx = audioCtx || new Ctx();
        audioCtx.resume?.();
      }
    } catch (error) {}
  }

  function attachGestureListeners() {
    gestureEvents.forEach((name) =>
      window.addEventListener(name, unlockOnGesture, { once: true, capture: true })
    );
  }

  function detachGestureListeners() {
    gestureEvents.forEach((name) =>
      window.removeEventListener(name, unlockOnGesture, { capture: true })
    );
  }

  // ---------- Aviso visual ----------
  function startTitleFlash() {
    if (titleTimer != null) return;
    originalTitle = document.title;
    let on = false;
    titleTimer = window.setInterval(() => {
      on = !on;
      document.title = on ? "⚠ ANTI-BOT CHECK" : originalTitle;
    }, 700);
  }

  function stopTitleFlash() {
    if (titleTimer != null) {
      window.clearInterval(titleTimer);
      titleTimer = null;
    }
    if (originalTitle != null) {
      document.title = originalTitle;
      originalTitle = null;
    }
  }

  function showNotice(seconds) {
    let notice = document.getElementById(noticeId);
    if (!notice) {
      notice = document.createElement("div");
      notice.id = noticeId;
      Object.assign(notice.style, {
        position: "fixed", top: "20px", left: "50%", transform: "translateX(-50%)",
        zIndex: "2147483647", background: "#8b0000", color: "#fff",
        padding: "16px 24px", border: "2px solid #ff5555", borderRadius: "8px",
        font: "bold 18px sans-serif", boxShadow: "0 4px 20px #0009", textAlign: "center",
        pointerEvents: "none",
      });
      document.body.appendChild(notice);
    }

    notice.textContent = seconds != null
      ? `⚠ ANTI-BOT RUNE CHECK en ${seconds}s — Atiéndelo manualmente`
      : "⚠ ANTI-BOT RUNE CHECK — Atiéndelo manualmente";

    startTitleFlash();
    if (noticeTimer != null) window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(hideNotice, config.noticeMaxMs);
  }

  function hideNotice() {
    if (noticeTimer != null) {
      window.clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    document.getElementById(noticeId)?.remove();
    stopTitleFlash();
  }

  // ---------- Lógica de detección ----------
  function handleText(text, source) {
    if (!state.running || !text) return false;

    if (passedRe.test(text)) {
      hideNotice();
      bot.log("anti-bot verification passed", { source });
      return true;
    }

    const match = checkRe.exec(text);
    if (!match) return false;

    const now = Date.now();
    if (now - state.lastAlertAt < config.cooldownMs) return true; // misma alerta vista por otra vía

    state.lastAlertAt = now;
    state.lastSeconds = match[1] != null ? Number(match[1]) : null;
    state.lastSource = source;

    console.warn("[AntiBot] ¡Comprobación detectada!", { text, source });
    raiseAlarm();
    showNotice(state.lastSeconds);
    return true;
  }

  // ---------- Hook 1: PacketHandler.handleServerMessage ----------
  function installPacketHook() {
    if (packetHook) return true;

    const Handler = typeof PacketHandler !== "undefined" ? PacketHandler : window.PacketHandler;
    const proto = Handler?.prototype;
    if (!proto || typeof proto.handleServerMessage !== "function") return false;

    const original = proto.handleServerMessage;
    const wrapper = function () {
      if (state.running) {
        try {
          for (let i = 0; i < arguments.length; i += 1) {
            const text = extractText(arguments[i]);
            if (config.debug && state.debugLogged < 20) {
              state.debugLogged += 1;
              console.log("[AntiBot][debug] handleServerMessage arg", typeof arguments[i], arguments[i], "->", text);
            }
            if (handleText(text, "packet")) break;
          }
        } catch (error) {
          console.error("[AntiBot] packet hook error", error);
        }
      }
      return original.apply(this, arguments);
    };

    proto.handleServerMessage = wrapper;
    packetHook = { proto, original, wrapper };
    bot.log("anti-bot packet hook installed");
    return true;
  }

  function removePacketHook() {
    if (!packetHook) return;
    const { proto, original, wrapper } = packetHook;
    // Solo restauramos si nadie parcheó encima; si no, el wrapper queda inerte (running=false).
    if (proto.handleServerMessage === wrapper) {
      proto.handleServerMessage = original;
    }
    packetHook = null;
  }

  // ---------- Hook 2: mensajes rojos (setCancelMessage) ----------
  function installCancelHook() {
    if (cancelUnsub || typeof bot.onCancelMessage !== "function") return;
    cancelUnsub = bot.onCancelMessage((message) => handleText(extractText(message), "cancel-message"));
  }

  function removeCancelHook() {
    if (cancelUnsub) {
      try { cancelUnsub(); } catch (error) {}
      cancelUnsub = null;
    }
  }

  // ---------- Hook 3: sondeo del chat ----------
  function readChannelEntries() {
    const channels = window.gameClient?.interface?.channelManager?.channels || [];
    const out = [];
    for (const channel of channels) {
      for (const entry of channel?.__contents || []) {
        out.push({
          key: `${channel?.name}|${entry?.__time}|${entry?.message}`,
          text: String(entry?.message || ""),
        });
      }
    }
    return out;
  }

  function seedSeen() {
    readChannelEntries().forEach((entry) => seen.add(entry.key));
  }

  function pollChannels() {
    if (!state.running) return;
    try {
      for (const entry of readChannelEntries()) {
        if (seen.has(entry.key)) continue;
        seen.add(entry.key);
        handleText(entry.text, "channel");
      }
      if (seen.size > 2000) {
        seen.clear();
        seedSeen();
      }
    } catch (error) {
      console.error("[AntiBot] poll error", error);
    }
  }

  function logHookDiagnostics() {
    const Handler = typeof PacketHandler !== "undefined" ? PacketHandler : window.PacketHandler;
    console.warn("[AntiBot] no se pudo instalar el hook de PacketHandler.handleServerMessage", {
      hasPacketHandler: !!Handler,
      methods: Handler?.prototype
        ? Object.getOwnPropertyNames(Handler.prototype).filter((n) => /message|chat|text/i.test(n))
        : [],
    });
  }

  // ---------- Ciclo de vida ----------
  function start(overrides = {}) {
    Object.assign(config, overrides, { enabled: true });
    persistConfig();

    if (state.running) return false;
    state.running = true;
    state.debugLogged = 0;

    seedSeen();
    attachGestureListeners();
    installCancelHook();

    installAttempts = 0;
    if (!installPacketHook()) {
      installTimer = window.setInterval(() => {
        installAttempts += 1;
        if (installPacketHook()) {
          window.clearInterval(installTimer);
          installTimer = null;
        } else if (installAttempts === 30) {
          logHookDiagnostics(); // el sondeo del chat sigue cubriendo mientras tanto
        }
      }, 1000);
    }

    pollTimer = window.setInterval(pollChannels, Math.max(250, Number(config.pollMs) || 1000));
    bot.log("anti-bot started");
    return true;
  }

  function stop(options = {}) {
    const shouldPersistEnabled = options.persistEnabled !== false;
    state.running = false;

    if (installTimer != null) { window.clearInterval(installTimer); installTimer = null; }
    if (pollTimer != null) { window.clearInterval(pollTimer); pollTimer = null; }

    removePacketHook();
    removeCancelHook();
    detachGestureListeners();
    hideNotice();
    seen.clear();

    if (shouldPersistEnabled) {
      config.enabled = false;
      persistConfig();
    }

    bot.log("anti-bot stopped");
    return true;
  }

  function status() {
    return {
      running: state.running,
      config: { ...config },
      hooks: {
        packet: !!packetHook,
        cancelMessage: !!cancelUnsub,
        channelPoll: pollTimer != null,
      },
      lastAlertAt: state.lastAlertAt,
      lastSeconds: state.lastSeconds,
      lastSource: state.lastSource,
    };
  }

  function updateConfig(next = {}) {
    Object.assign(config, next);
    persistConfig();
    return { ...config };
  }

  bot.addCleanup(() => stop({ persistEnabled: false }));

  bot.antiBot = {
    start,
    stop,
    status,
    updateConfig,
    checkMessage: (text) => handleText(String(text || ""), "manual"),
    debug(enabled = true) {
      config.debug = !!enabled;
      state.debugLogged = 0;
      persistConfig();
      return config.debug;
    },
    config,
  };

  if (config.enabled) start();
};window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installTrackerModule = function installTrackerModule(bot) {
  const configStorageKey = "minibiaCopilot.tracker.config";
  const deathsStorageKey = "minibiaCopilot.tracker.deaths";
  const trackedStorageKey = "minibiaCopilot.tracker.tracked";
  const seenDeathsStorageKey = "minibiaCopilot.tracker.seenDeathKeys";
  const infoStorageKey = "minibiaCopilot.tracker.info";

  const state = {
    running: false,
    pollTimerId: null,
    expireTimerId: null,
    lastPollAt: 0,
    lastOnlineSet: new Set(),
    lastError: null,
    pollInFlight: false,
  };

  const config = Object.assign(
    {
      pollIntervalMs: 120000,
      retentionMs: 30 * 60 * 1000,
      onlineUrl: "/api/online",
      characterApiUrlTemplate: "/api/character?name={name}",
      characterPageUrlTemplate: "/character.html?name={name}",
      enabled: false,
    },
    bot.storage.get(configStorageKey, {})
  );

  if (config.onlineUrl === "/online.html") {
    config.onlineUrl = "/api/online";
  }
  if (!config.characterApiUrlTemplate) {
    config.characterApiUrlTemplate = "/api/character?name={name}";
  }
  if (!config.characterPageUrlTemplate) {
    config.characterPageUrlTemplate = "/character.html?name={name}";
  }

  const validCategories = new Set(["enemy", "friendly"]);
  const defaultCategory = "enemy";

  function normalizeCategory(value) {
    const raw = String(value || "").trim().toLowerCase();
    return validCategories.has(raw) ? raw : defaultCategory;
  }

  function normalizeName(value) {
    return String(value || "").trim();
  }

  function normalizeKey(value) {
    return normalizeName(value).toLowerCase();
  }

  function normalizeTrackedNames(value) {
    const list = Array.isArray(value) ? value : [];
    const dedup = new Map();
    list.forEach((entry) => {
      if (entry == null) return;
      let name;
      let category;
      if (typeof entry === "string") {
        name = normalizeName(entry);
        category = defaultCategory;
      } else if (typeof entry === "object") {
        name = normalizeName(entry.name);
        category = normalizeCategory(entry.category);
      } else {
        return;
      }
      const key = normalizeKey(name);
      if (key) dedup.set(key, { name, category });
    });
    return Array.from(dedup.values());
  }

  let trackedPlayers = normalizeTrackedNames(bot.storage.get(trackedStorageKey, []));
  let recentDeaths = normalizeDeathRecords(bot.storage.get(deathsStorageKey, []));
  let seenDeathKeys = new Set(bot.storage.get(seenDeathsStorageKey, []) || []);

  function normalizeInfoCache(value) {
    const out = {};
    if (!value || typeof value !== "object") return out;
    Object.keys(value).forEach((key) => {
      const entry = value[key];
      if (!entry || typeof entry !== "object") return;
      out[String(key).toLowerCase()] = {
        level: Number.isFinite(Number(entry.level)) ? Number(entry.level) : null,
        vocation: entry.vocation ? String(entry.vocation).trim() : null,
        lastUpdatedAt: Number.isFinite(Number(entry.lastUpdatedAt)) ? Number(entry.lastUpdatedAt) : 0,
      };
    });
    return out;
  }

  let characterInfoCache = normalizeInfoCache(bot.storage.get(infoStorageKey, {}));

  function persistInfoCache() {
    bot.storage.set(infoStorageKey, characterInfoCache);
  }

  function getPlayerInfo(name) {
    const raw = characterInfoCache[normalizeKey(name)];
    if (!raw) return null;
    return {
      level: raw.level,
      vocation: resolveVocation(raw.vocation),
      lastUpdatedAt: raw.lastUpdatedAt || 0,
    };
  }

  function updatePlayerInfo(name, level, vocation, now = Date.now()) {
    const key = normalizeKey(name);
    if (!key) return;
    const current = characterInfoCache[key] || { level: null, vocation: null, lastUpdatedAt: 0 };
    const resolvedVocation = vocation != null && vocation !== ""
      ? resolveVocation(vocation)
      : current.vocation;
    const next = {
      level: Number.isFinite(Number(level)) ? Number(level) : current.level,
      vocation: resolvedVocation,
      lastUpdatedAt: now,
    };
    if (next.level === current.level && next.vocation === current.vocation) {
      current.lastUpdatedAt = now;
      return;
    }
    characterInfoCache[key] = next;
    persistInfoCache();
  }

  function getPlayerCategory(name) {
    const key = normalizeKey(name);
    const found = trackedPlayers.find((p) => normalizeKey(p.name) === key);
    return found?.category || defaultCategory;
  }

  function getTrackedNamesArray() {
    return trackedPlayers.map((p) => p.name);
  }

  function normalizeDeathRecords(value) {
    if (!Array.isArray(value)) return [];
    return value
      .map((entry) => {
        if (!entry) return null;
        const name = normalizeName(entry.name);
        const at = Number(entry.at);
        if (!name || !Number.isFinite(at)) return null;
        return {
          name,
          at,
          level: entry.level ?? null,
          description: String(entry.description || ""),
          dedupKey: String(entry.dedupKey || ""),
        };
      })
      .filter(Boolean);
  }

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }
  function persistTracked() {
    bot.storage.set(trackedStorageKey, trackedPlayers);
  }
  function persistDeaths() {
    bot.storage.set(deathsStorageKey, recentDeaths);
  }
  function persistSeenDeathKeys() {
    bot.storage.set(seenDeathsStorageKey, Array.from(seenDeathKeys));
  }

  function expireOldDeaths(now = Date.now()) {
    const cutoff = now - Math.max(60000, Number(config.retentionMs) || 1800000);
    const next = recentDeaths.filter((entry) => entry.at >= cutoff);
    if (next.length !== recentDeaths.length) {
      recentDeaths = next;
      persistDeaths();
      const keep = new Set(next.map((d) => d.dedupKey).filter(Boolean));
      const newSeen = new Set();
      seenDeathKeys.forEach((key) => {
        if (keep.has(key)) newSeen.add(key);
      });
      if (newSeen.size !== seenDeathKeys.size) {
        seenDeathKeys = newSeen;
        persistSeenDeathKeys();
      }
      try { bot.ui?.refreshTrackerStatus?.(); } catch (error) {}
    }
  }

  function buildCharacterApiUrl(name) {
    const template = String(config.characterApiUrlTemplate || "/api/character?name={name}");
    return template.replace("{name}", encodeURIComponent(name));
  }

  function buildCharacterPageUrl(name) {
    const template = String(config.characterPageUrlTemplate || "/character.html?name={name}");
    return template.replace("{name}", encodeURIComponent(name));
  }

  async function fetchAny(url) {
    const headers = {
      "Accept": "application/json, text/html;q=0.9, */*;q=0.5",
      "X-Requested-With": "XMLHttpRequest",
    };
    try {
      const sameOrigin = String(window.location?.origin || "").startsWith("http");
      if (sameOrigin) headers["Referer"] = window.location.href;
    } catch (error) {}

    const response = await fetch(url, {
      credentials: "include",
      headers,
      cache: "no-store",
      mode: "same-origin",
      redirect: "follow",
    });
    const contentType = String(response.headers.get("content-type") || "");
    const text = await response.text();
    if (!response.ok) {
      const snippet = text ? text.slice(0, 120).replace(/\s+/g, " ") : "";
      const cfRay = response.headers.get("cf-ray") || "";
      throw new Error(`HTTP ${response.status} fetching ${url}${cfRay ? ` (cf-ray ${cfRay})` : ""}${snippet ? ` — ${snippet}` : ""}`);
    }
    let json = null;
    if (contentType.includes("application/json")) {
      try { json = JSON.parse(text); } catch (error) {}
    }
    if (json == null && text && (text[0] === "{" || text[0] === "[")) {
      try { json = JSON.parse(text); } catch (error) {}
    }
    return { text, json, contentType };
  }

  function parseHtml(html) {
    try {
      const parser = new DOMParser();
      return parser.parseFromString(html, "text/html");
    } catch (error) {
      return null;
    }
  }

  function collectStrings(value, key, out) {
    if (!value) return;
    if (Array.isArray(value)) {
      value.forEach((entry) => collectStrings(entry, key, out));
      return;
    }
    if (typeof value === "object") {
      const candidate = value[key];
      if (typeof candidate === "string") {
        const trimmed = candidate.trim();
        if (trimmed) out.add(trimmed);
      }
      Object.keys(value).forEach((subKey) => collectStrings(value[subKey], key, out));
    }
  }

  function extractOnlineNamesFromJson(json) {
    if (!json) return new Set();
    const out = new Set();
    const arrayCandidate =
      (Array.isArray(json) && json) ||
      json.players ||
      json.online ||
      json.list ||
      json.results ||
      json.data ||
      null;
    if (Array.isArray(arrayCandidate)) {
      arrayCandidate.forEach((entry) => {
        if (typeof entry === "string") {
          const trimmed = entry.trim();
          if (trimmed) out.add(trimmed);
        } else if (entry && typeof entry === "object") {
          const candidates = [entry.name, entry.character, entry.playerName, entry.character_name, entry.charname];
          for (const candidate of candidates) {
            if (typeof candidate === "string" && candidate.trim()) {
              out.add(candidate.trim());
              break;
            }
          }
        }
      });
    }
    if (!out.size) {
      collectStrings(json, "name", out);
    }
    return out;
  }

  function extractOnlineNamesFromHtml(doc) {
    if (!doc) return new Set();
    const names = new Set();
    const anchors = doc.querySelectorAll('a[href*="character.html"]');
    anchors.forEach((anchor) => {
      const href = anchor.getAttribute("href") || "";
      const match = href.match(/[?&]name=([^&#]+)/i);
      const name = match
        ? decodeURIComponent(match[1].replace(/\+/g, " ")).trim()
        : (anchor.textContent || "").trim();
      if (name) names.add(name);
    });
    return names;
  }

  function extractOnlineNames(result) {
    if (!result) return new Set();
    if (result.json) {
      const fromJson = extractOnlineNamesFromJson(result.json);
      if (fromJson.size) return fromJson;
    }
    if (result.text) {
      return extractOnlineNamesFromHtml(parseHtml(result.text));
    }
    return new Set();
  }

  const VOCATION_NAMES = {
    0: "None",
    1: "Knight",
    2: "Paladin",
    3: "Sorcerer",
    4: "Druid",
    5: "Elite Knight",
    6: "Royal Paladin",
    7: "Master Sorcerer",
    8: "Elder Druid",
  };

  function resolveVocation(value) {
    if (value == null) return null;
    if (typeof value === "number" && Number.isFinite(value)) {
      return VOCATION_NAMES[value] || `Vocation ${value}`;
    }
    const str = String(value).trim();
    if (!str) return null;
    if (/^-?\d+$/.test(str)) {
      const n = Number(str);
      return VOCATION_NAMES[n] || `Vocation ${n}`;
    }
    return str;
  }

  function extractCharacterInfoFromJson(json) {
    if (!json || typeof json !== "object") return { level: null, vocation: null };
    const candidates = [json, json.character, json.player, json.data, json.profile].filter(Boolean);
    let level = null;
    let vocation = null;
    for (const candidate of candidates) {
      if (level == null) {
        const lvl = candidate.level ?? candidate.lvl ?? candidate.lvlValue ?? candidate.experienceLevel;
        if (lvl != null && Number.isFinite(Number(lvl))) level = Number(lvl);
      }
      if (vocation == null) {
        const voc = candidate.vocation ?? candidate.vocationName ?? candidate.class ?? candidate.profession ?? candidate.job;
        if (voc != null && voc !== "") vocation = resolveVocation(voc);
      }
      if (level != null && vocation) break;
    }
    return { level, vocation };
  }

  function extractCharacterInfoFromHtml(doc) {
    if (!doc) return { level: null, vocation: null };
    const text = (doc.body?.textContent || "").replace(/\s+/g, " ").trim();
    let level = null;
    let vocation = null;

    const levelMatch = text.match(/level\s*[:\-]?\s*(\d{1,4})/i);
    if (levelMatch) level = Number(levelMatch[1]);

    const vocationMatch = text.match(
      /vocation\s*[:\-]?\s*([A-Za-z][A-Za-z\s]{2,40}?)(?=\s+(?:level|world|residence|sex|gender|guild|last|account|profile|character|email|created|residence|status|premium|points|deaths|achievements|\d|$))/i
    );
    if (vocationMatch) {
      vocation = vocationMatch[1].trim().replace(/\s+/g, " ").replace(/[.,;:]+$/, "");
    }

    if (!vocation) {
      const tableMatch = text.match(/vocation\s+([A-Za-z][A-Za-z\s]{2,40})/i);
      if (tableMatch) vocation = tableMatch[1].trim().replace(/\s+/g, " ").replace(/[.,;:]+$/, "");
    }

    return { level, vocation };
  }

  function extractCharacterDeathsFromJson(json, name) {
    if (!json) return [];
    const out = [];
    const lowerName = name.toLowerCase();

    function tryArray(candidate) {
      if (!Array.isArray(candidate)) return;
      candidate.forEach((entry) => {
        if (!entry || typeof entry !== "object") return;
        const dateRaw =
          entry.date || entry.time || entry.timestamp || entry.at || entry.died_at || entry.created_at || null;
        const at = dateRaw == null ? null :
          (typeof dateRaw === "number" ? (dateRaw < 1e12 ? dateRaw * 1000 : dateRaw) : parseDeathDate(String(dateRaw)));
        if (at == null) return;
        const level = entry.level != null ? Number(entry.level) : null;
        const description = String(
          entry.description || entry.cause || entry.killer || entry.text || entry.message || ""
        ).trim();
        const dedupKey = `${lowerName}|${at}|${description.slice(0, 60).toLowerCase()}`;
        out.push({ name, at, level: Number.isFinite(level) ? level : null, description, dedupKey });
      });
    }

    tryArray(json.deaths);
    if (!out.length) tryArray(json.death_history);
    if (!out.length) tryArray(json.deathlist);
    if (!out.length && json.character) {
      tryArray(json.character.deaths);
      tryArray(json.character.death_history);
    }
    return out;
  }

  function parseDeathDate(raw) {
    if (!raw) return null;
    const direct = Date.parse(raw);
    if (Number.isFinite(direct)) return direct;
    const isoLike = String(raw).trim().replace(/(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(:\d{2})?)/, "$1T$2");
    const second = Date.parse(isoLike);
    if (Number.isFinite(second)) return second;
    const monthMatch = String(raw).match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})[ ,]+(\d{1,2}):(\d{2})/);
    if (monthMatch) {
      const probe = Date.parse(`${monthMatch[2]} ${monthMatch[1]} ${monthMatch[3]} ${monthMatch[4]}:${monthMatch[5]}`);
      if (Number.isFinite(probe)) return probe;
    }
    return null;
  }

  function extractCharacterDeaths(doc, name) {
    if (!doc) return [];
    const lowerName = name.toLowerCase();
    const deaths = [];

    const rows = doc.querySelectorAll("tr, li, .death, .death-entry, [data-death]");
    rows.forEach((row) => {
      const text = (row.textContent || "").replace(/\s+/g, " ").trim();
      if (!text) return;

      if (!/(died|killed by|slain|death)/i.test(text)) {
        if (!/\b\d{4}-\d{2}-\d{2}\b/.test(text) && !/\b\d{1,2}\s+\w+\s+\d{4}\b/.test(text)) {
          return;
        }
      }

      let at = null;
      const cells = row.querySelectorAll("td, span, time, .death-date, [data-date]");
      cells.forEach((cell) => {
        if (at != null) return;
        const candidate = cell.getAttribute?.("datetime") || cell.getAttribute?.("data-date") || cell.textContent;
        const parsed = parseDeathDate(candidate);
        if (parsed != null) at = parsed;
      });
      if (at == null) {
        const dateGuess = text.match(/(\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}(?::\d{2})?)|(\d{1,2}\s+[A-Za-z]+\s+\d{4}[,\s]+\d{1,2}:\d{2})/);
        if (dateGuess) at = parseDeathDate(dateGuess[0]);
      }
      if (at == null) return;

      const levelMatch = text.match(/(?:level|lvl)\s*[:\-]?\s*(\d+)/i);
      const level = levelMatch ? Number(levelMatch[1]) : null;

      let description = text;
      const colonIndex = text.indexOf(",");
      if (colonIndex > 0 && colonIndex < 60) description = text.slice(colonIndex + 1).trim();
      if (description.length > 240) description = description.slice(0, 240) + "…";

      const dedupKey = `${lowerName}|${at}|${description.slice(0, 60).toLowerCase()}`;
      deaths.push({ name, at, level, description, dedupKey });
    });

    const dedup = new Map();
    deaths.forEach((entry) => {
      if (!dedup.has(entry.dedupKey)) dedup.set(entry.dedupKey, entry);
    });
    return Array.from(dedup.values()).sort((a, b) => a.at - b.at);
  }

  async function fetchCharacterDeaths(name) {
    let deaths = [];
    let info = null;

    try {
      const apiResult = await fetchAny(buildCharacterApiUrl(name));
      if (apiResult.json) {
        info = extractCharacterInfoFromJson(apiResult.json);
        const fromJson = extractCharacterDeathsFromJson(apiResult.json, name);
        if (fromJson.length) deaths = fromJson;
      } else if (apiResult.text) {
        const doc = parseHtml(apiResult.text);
        info = extractCharacterInfoFromHtml(doc);
        const fromHtml = extractCharacterDeaths(doc, name);
        if (fromHtml.length) deaths = fromHtml;
      }
    } catch (error) {
      bot.log("tracker: character api fetch failed, falling back to page", {
        name,
        error: error?.message || String(error),
      });
    }

    if (!deaths.length || !info || (info.level == null && !info.vocation)) {
      try {
        const pageResult = await fetchAny(buildCharacterPageUrl(name));
        let pageInfo = null;
        let pageDeaths = [];
        if (pageResult.json) {
          pageInfo = extractCharacterInfoFromJson(pageResult.json);
          pageDeaths = extractCharacterDeathsFromJson(pageResult.json, name);
        } else if (pageResult.text) {
          const doc = parseHtml(pageResult.text);
          pageInfo = extractCharacterInfoFromHtml(doc);
          pageDeaths = extractCharacterDeaths(doc, name);
        }
        if (!info) info = pageInfo;
        else {
          if (info.level == null && pageInfo?.level != null) info.level = pageInfo.level;
          if (!info.vocation && pageInfo?.vocation) info.vocation = pageInfo.vocation;
        }
        if (!deaths.length && pageDeaths.length) deaths = pageDeaths;
      } catch (error) {
        bot.log("tracker: character page fetch failed", {
          name,
          error: error?.message || String(error),
        });
      }
    }

    if (info && (info.level != null || info.vocation)) {
      updatePlayerInfo(name, info.level, info.vocation);
    }
    return deaths;
  }

  async function pollOnce(now = Date.now()) {
    if (state.pollInFlight) return false;
    state.pollInFlight = true;

    const previousOnlineKeys = state.lastOnlineSet;
    const isFirstPoll = previousOnlineKeys.size === 0 && !state.lastPollAt;

    try {
      const onlineResult = await fetchAny(config.onlineUrl);
      const onlineNames = extractOnlineNames(onlineResult);

      const onlineKeys = new Set();
      onlineNames.forEach((n) => onlineKeys.add(normalizeKey(n)));
      state.lastOnlineSet = onlineKeys;

      if (!isFirstPoll) {
        for (const trackedPlayer of trackedPlayers) {
          const trackedName = trackedPlayer.name;
          const key = normalizeKey(trackedName);
          const wasOnline = previousOnlineKeys.has(key);
          const isOnlineNow = onlineKeys.has(key);
          if (!wasOnline && isOnlineNow) {
            try {
              bot.ui?.showTrackerNotification?.("login", trackedName, { category: trackedPlayer.category });
            } catch (error) {}
            bot.log("tracker: login observed", { name: trackedName, category: trackedPlayer.category });
          }
        }
      }

      const cutoff = now - Math.max(60000, Number(config.retentionMs) || 1800000);
      let appended = 0;
      const newDeathsForNotifications = [];

      for (const trackedPlayer of trackedPlayers) {
        const trackedName = trackedPlayer.name;
        const deaths = await fetchCharacterDeaths(trackedName);
        for (const death of deaths) {
          if (death.at < cutoff) continue;
          if (seenDeathKeys.has(death.dedupKey)) continue;
          seenDeathKeys.add(death.dedupKey);
          recentDeaths.push(death);
          appended += 1;
          if (!isFirstPoll) newDeathsForNotifications.push(death);
          bot.log("tracker: new death observed", {
            name: death.name,
            at: new Date(death.at).toISOString(),
            level: death.level,
            description: death.description.slice(0, 80),
          });
        }
      }

      if (appended > 0) {
        recentDeaths.sort((a, b) => a.at - b.at);
        persistDeaths();
        persistSeenDeathKeys();
      }

      newDeathsForNotifications.forEach((death) => {
        const category = getPlayerCategory(death.name);
        try {
          bot.ui?.showTrackerNotification?.("death", death.name, { ...death, category });
        } catch (error) {}
      });

      state.lastPollAt = now;
      state.lastError = null;
      expireOldDeaths(now);
      try { bot.ui?.refreshTrackerStatus?.(); } catch (error) {}
      return true;
    } catch (error) {
      state.lastError = error?.message || String(error);
      bot.log("tracker: poll failed", { error: state.lastError });
      try { bot.ui?.refreshTrackerStatus?.(); } catch (error2) {}
      return false;
    } finally {
      state.pollInFlight = false;
    }
  }

  function schedulePoll() {
    stopPollTimer();
    if (!state.running) return;
    const interval = Math.max(30000, Math.min(600000, Number(config.pollIntervalMs) || 120000));
    state.pollTimerId = window.setInterval(() => {
      pollOnce().catch((error) => {
        bot.log("tracker: poll exception", error?.message || error);
      });
    }, interval);
  }

  function stopPollTimer() {
    if (state.pollTimerId != null) {
      window.clearInterval(state.pollTimerId);
      state.pollTimerId = null;
    }
  }

  function startExpireTimer() {
    if (state.expireTimerId != null) return;
    state.expireTimerId = window.setInterval(() => expireOldDeaths(), 30000);
  }

  function stopExpireTimer() {
    if (state.expireTimerId != null) {
      window.clearInterval(state.expireTimerId);
      state.expireTimerId = null;
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides);
    config.enabled = true;
    persistConfig();
    if (state.running) {
      bot.log("tracker already running");
      return false;
    }
    state.running = true;
    schedulePoll();
    startExpireTimer();
    pollOnce().catch(() => {});
    bot.log("tracker started", {
      pollIntervalMs: config.pollIntervalMs,
      retentionMs: config.retentionMs,
      tracked: trackedPlayers.length,
    });
    return true;
  }

  function stop(options = {}) {
    const persistEnabled = options.persistEnabled !== false;
    state.running = false;
    stopPollTimer();
    stopExpireTimer();
    if (persistEnabled) {
      config.enabled = false;
      persistConfig();
    }
    bot.log("tracker stopped");
    return true;
  }

  function addTracked(name, category) {
    const normalized = normalizeName(name);
    if (!normalized) return null;
    const key = normalizeKey(normalized);
    const cat = normalizeCategory(category);
    if (trackedPlayers.some((p) => normalizeKey(p.name) === key)) return null;
    trackedPlayers.push({ name: normalized, category: cat });
    persistTracked();
    bot.log("tracker: added", { name: normalized, category: cat });
    if (state.running) pollOnce().catch(() => {});
    try { bot.ui?.refreshTrackerStatus?.(); } catch (error) {}
    return { name: normalized, category: cat };
  }

  function removeTracked(name) {
    const key = normalizeKey(name);
    const before = trackedPlayers.length;
    trackedPlayers = trackedPlayers.filter((p) => normalizeKey(p.name) !== key);
    if (before === trackedPlayers.length) return false;
    persistTracked();
    bot.log("tracker: removed", { name });
    try { bot.ui?.refreshTrackerStatus?.(); } catch (error) {}
    return true;
  }

  function setCategory(name, category) {
    const key = normalizeKey(name);
    const cat = normalizeCategory(category);
    const found = trackedPlayers.find((p) => normalizeKey(p.name) === key);
    if (!found) return false;
    if (found.category === cat) return true;
    found.category = cat;
    persistTracked();
    bot.log("tracker: category changed", { name: found.name, category: cat });
    try { bot.ui?.refreshTrackerStatus?.(); } catch (error) {}
    return true;
  }

  function getTrackedNames(category) {
    if (!category) return getTrackedNamesArray();
    const cat = normalizeCategory(category);
    return trackedPlayers.filter((p) => p.category === cat).map((p) => p.name);
  }

  function isOnline(name) {
    return state.lastOnlineSet.has(normalizeKey(name));
  }

  function getRecentDeaths(category, now = Date.now()) {
    expireOldDeaths(now);
    if (!category) return recentDeaths.slice().sort((a, b) => b.at - a.at);
    const cat = normalizeCategory(category);
    return recentDeaths
      .filter((d) => getPlayerCategory(d.name) === cat)
      .sort((a, b) => b.at - a.at);
  }

  function annotatePlayers(players) {
    return players.map((p) => {
      const info = getPlayerInfo(p.name);
      return {
        name: p.name,
        category: p.category,
        level: info?.level ?? null,
        vocation: info?.vocation ?? null,
        infoUpdatedAt: info?.lastUpdatedAt || 0,
      };
    })
    .sort((a, b) => {
      const onlineDelta = (isOnline(b.name) ? 1 : 0) - (isOnline(a.name) ? 1 : 0);
      if (onlineDelta !== 0) return onlineDelta;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
  }

  function sortDeaths(deaths) {
    return deaths.slice().sort((a, b) => {
      const onlineDelta = (isOnline(b.name) ? 1 : 0) - (isOnline(a.name) ? 1 : 0);
      if (onlineDelta !== 0) return onlineDelta;
      const nameDelta = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      if (nameDelta !== 0) return nameDelta;
      return Number(b.at || 0) - Number(a.at || 0);
    });
  }

  function status() {
    const allNames = getTrackedNamesArray();
    const enemyPlayers = trackedPlayers.filter((p) => p.category === "enemy");
    const friendlyPlayers = trackedPlayers.filter((p) => p.category === "friendly");
    return {
      running: state.running,
      config: { ...config },
      tracked: allNames,
      trackedPlayers: trackedPlayers.map((p) => ({ ...p })),
      enemy: enemyPlayers.map((p) => p.name),
      friendly: friendlyPlayers.map((p) => p.name),
      enemyDetails: annotatePlayers(enemyPlayers),
      friendlyDetails: annotatePlayers(friendlyPlayers),
      online: allNames.filter((n) => isOnline(n)),
      offline: allNames.filter((n) => !isOnline(n)),
      enemyDeaths: sortDeaths(getRecentDeaths("enemy")),
      friendlyDeaths: sortDeaths(getRecentDeaths("friendly")),
      recentDeaths: sortDeaths(getRecentDeaths()),
      lastPollAt: state.lastPollAt,
      lastError: state.lastError,
      pollInFlight: state.pollInFlight,
      onlineCount: state.lastOnlineSet.size,
    };
  }

  function updateConfig(nextConfig = {}) {
    Object.assign(config, nextConfig);
    persistConfig();
    if (state.running) schedulePoll();
    bot.log("tracker config updated", { ...config });
    return { ...config };
  }

  async function debugFetch(name) {
    if (!name) {
      const url = config.onlineUrl;
      try {
        const result = await fetchAny(url);
        const names = Array.from(extractOnlineNames(result));
        return {
          url,
          contentType: result.contentType,
          bodyLength: result.text?.length || 0,
          gotJson: !!result.json,
          sample: result.text?.slice(0, 600) || "",
          jsonSample: result.json ? JSON.stringify(result.json).slice(0, 600) : null,
          onlineSample: names.slice(0, 20),
          onlineCount: names.size || names.length,
        };
      } catch (error) {
        return { url, error: error?.message || String(error) };
      }
    }

    const apiUrl = buildCharacterApiUrl(name);
    const pageUrl = buildCharacterPageUrl(name);
    let apiResult = null;
    let pageResult = null;
    try { apiResult = await fetchAny(apiUrl); } catch (error) { apiResult = { error: error?.message || String(error) }; }
    try { pageResult = await fetchAny(pageUrl); } catch (error) { pageResult = { error: error?.message || String(error) }; }

    const apiDeaths = apiResult?.json ? extractCharacterDeathsFromJson(apiResult.json, name) : [];
    const pageDeaths = pageResult?.text ? extractCharacterDeaths(parseHtml(pageResult.text), name) : [];

    return {
      apiUrl,
      apiContentType: apiResult?.contentType,
      apiGotJson: !!apiResult?.json,
      apiSample: apiResult?.text?.slice(0, 600) || apiResult?.error || "",
      apiJsonSample: apiResult?.json ? JSON.stringify(apiResult.json).slice(0, 800) : null,
      apiDeaths,
      pageUrl,
      pageContentType: pageResult?.contentType,
      pageBodyLength: pageResult?.text?.length || 0,
      pageSample: pageResult?.text?.slice(0, 600) || pageResult?.error || "",
      pageDeaths,
    };
  }

  function clearDeaths() {
    recentDeaths = [];
    seenDeathKeys.clear();
    persistDeaths();
    persistSeenDeathKeys();
    try { bot.ui?.refreshTrackerStatus?.(); } catch (error) {}
    return true;
  }

  bot.addCleanup(() => {
    stopPollTimer();
    stopExpireTimer();
  });

  if (config.enabled) start();

  bot.tracker = {
    start,
    stop,
    status,
    updateConfig,
    addTracked,
    removeTracked,
    setCategory,
    getTrackedNames,
    getTrackedPlayers: () => trackedPlayers.map((p) => ({ ...p })),
    getPlayerCategory,
    getPlayerInfo,
    isOnline,
    getRecentDeaths,
    pollOnce: () => pollOnce(),
    debugFetch,
    clearDeaths,
    config,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installAlphaWatchModule = function installAlphaWatchModule(bot) {
  const configStorageKey = "minibiaCopilot.alphaWatch.config";

  const state = {
    running: false,
    pollTimerId: null,
    seenIds: new Map(),
    lastSighting: null,
  };

  const config = Object.assign(
    {
      enabled: false,
      pollIntervalMs: 2000,
      pattern: "^alpha\\b",
      patternFlags: "i",
      sightingCooldownMs: 90000,
    },
    bot.storage.get(configStorageKey, {})
  );

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function getMatcher() {
    try {
      return new RegExp(String(config.pattern || "^alpha\\b"), String(config.patternFlags || "i"));
    } catch (error) {
      bot.log("alpha watch: invalid pattern, falling back to /^alpha\\b/i", { error: error?.message || error });
      return /^alpha\b/i;
    }
  }

  function pruneSeen(now) {
    const cutoff = now - Math.max(15000, Number(config.sightingCooldownMs) || 90000);
    for (const [id, seenAt] of state.seenIds.entries()) {
      if (seenAt < cutoff) state.seenIds.delete(id);
    }
  }

  function getVisibleAlphas() {
    const monsters = bot.xray?.getVisibleMonsters?.({ sameFloorOnly: true }) || [];
    const matcher = getMatcher();
    const playerId = window.gameClient?.player?.id;
    return monsters.filter((creature) => {
      if (!creature || creature.masterId === playerId) return false;
      const name = String(creature.name || "").trim();
      return matcher.test(name);
    });
  }

  function tick() {
    if (!state.running) return;
    try {
      const now = Date.now();
      pruneSeen(now);

      const alphas = getVisibleAlphas();
      const playerPosition = bot.getPlayerPosition?.();

      for (const creature of alphas) {
        const id = Number(creature.id);
        if (!Number.isFinite(id)) continue;
        if (state.seenIds.has(id)) continue;
        state.seenIds.set(id, now);

        const pos = creature.getPosition?.() || creature.__position || null;
        let distance = null;
        if (pos && playerPosition && pos.z === playerPosition.z) {
          distance = Math.max(Math.abs(pos.x - playerPosition.x), Math.abs(pos.y - playerPosition.y));
        }

        state.lastSighting = {
          name: String(creature.name || "Alpha"),
          id,
          at: now,
          distance,
          position: pos ? { x: pos.x, y: pos.y, z: pos.z } : null,
        };

        bot.log("alpha watch: sighting", state.lastSighting);
        try {
          bot.ui?.showTrackerNotification?.("alpha", state.lastSighting.name, state.lastSighting);
        } catch (error) {}
      }

      try { bot.ui?.refreshAlphaWatchStatus?.(); } catch (error) {}
    } catch (error) {
      bot.log("alpha watch tick failed", error?.message || error);
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides);
    config.enabled = true;
    persistConfig();
    if (state.running) return false;
    state.running = true;
    const interval = Math.max(500, Math.min(10000, Number(config.pollIntervalMs) || 2000));
    state.pollTimerId = window.setInterval(tick, interval);
    bot.log("alpha watch started", { pollIntervalMs: interval, pattern: config.pattern });
    tick();
    return true;
  }

  function stop(options = {}) {
    const persistEnabled = options.persistEnabled !== false;
    state.running = false;
    if (state.pollTimerId != null) {
      window.clearInterval(state.pollTimerId);
      state.pollTimerId = null;
    }
    state.seenIds.clear();
    if (persistEnabled) {
      config.enabled = false;
      persistConfig();
    }
    bot.log("alpha watch stopped");
    return true;
  }

  function status() {
    const alphas = state.running ? getVisibleAlphas() : [];
    return {
      running: state.running,
      config: { ...config },
      visibleAlphas: alphas.map((c) => ({
        id: c.id,
        name: c.name,
        position: c.getPosition?.() || c.__position || null,
      })),
      lastSighting: state.lastSighting,
      seenRecently: state.seenIds.size,
    };
  }

  function updateConfig(nextConfig = {}) {
    Object.assign(config, nextConfig);
    persistConfig();
    if (state.running) {
      stop({ persistEnabled: false });
      start();
    }
    bot.log("alpha watch config updated", { ...config });
    return { ...config };
  }

  function clearSeen() {
    state.seenIds.clear();
    bot.log("alpha watch: cleared seen-creature memory");
    return true;
  }

  bot.addCleanup(() => {
    if (state.pollTimerId != null) {
      window.clearInterval(state.pollTimerId);
      state.pollTimerId = null;
    }
  });

  if (config.enabled) start();

  bot.alphaWatch = {
    start,
    stop,
    status,
    updateConfig,
    clearSeen,
    getVisibleAlphas,
    config,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installFightEstimatorModule = function installFightEstimatorModule(bot) {
  const configStorageKey = "minibiaCopilot.fightEstimator.config";
  const cacheStorageKey = "minibiaCopilot.fightEstimator.libraryCache";
  const wikiCacheStorageKey = "minibiaCopilot.fightEstimator.wikiCache";

  const config = Object.assign(
    {
      libraryUrl: "/api/library",
      cacheTtlMs: 30 * 60 * 1000,
      wikiBaseUrl: "https://tibia.fandom.com",
      wikiCacheTtlMs: 7 * 24 * 60 * 60 * 1000,
      enableWikiFallback: true,
    },
    bot.storage.get(configStorageKey, {})
  );

  const state = {
    monsters: null,
    monstersByKey: null,
    fetchedAt: 0,
    inFlightPromise: null,
    lastError: null,
    wikiCache: {},
    wikiInFlight: new Map(),
  };

  function loadWikiCache() {
    const raw = bot.storage.get(wikiCacheStorageKey, {});
    if (raw && typeof raw === "object") {
      const cutoff = Date.now() - Math.max(60000, Number(config.wikiCacheTtlMs) || 1);
      const next = {};
      Object.keys(raw).forEach((key) => {
        const entry = raw[key];
        if (entry && entry.fetchedAt > cutoff && entry.monster && entry.monster.name) {
          next[key] = entry;
        }
      });
      state.wikiCache = next;
    }
  }

  function persistWikiCache() {
    try { bot.storage.set(wikiCacheStorageKey, state.wikiCache); } catch (error) {}
  }

  function loadCache() {
    const raw = bot.storage.get(cacheStorageKey, null);
    if (!raw || !Array.isArray(raw.monsters) || !Number.isFinite(raw.fetchedAt)) return false;
    const age = Date.now() - raw.fetchedAt;
    if (age > Math.max(60000, Number(config.cacheTtlMs) || 1800000)) return false;
    state.monsters = raw.monsters;
    state.fetchedAt = raw.fetchedAt;
    rebuildIndex();
    return true;
  }

  function rebuildIndex() {
    const index = new Map();
    (state.monsters || []).forEach((monster) => {
      if (!monster?.name) return;
      index.set(String(monster.name).toLowerCase(), monster);
    });
    state.monstersByKey = index;
  }

  async function fetchLibrary({ force = false } = {}) {
    if (!force && state.monsters && Date.now() - state.fetchedAt < Math.max(60000, Number(config.cacheTtlMs) || 1800000)) {
      return state.monsters;
    }
    if (!force && loadCache()) return state.monsters;
    if (state.inFlightPromise) return state.inFlightPromise;

    state.inFlightPromise = (async () => {
      try {
        const headers = {
          "Accept": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        };
        try {
          if (window.location?.href) headers["Referer"] = window.location.href;
        } catch (error) {}
        const response = await fetch(config.libraryUrl, {
          credentials: "include",
          headers,
          cache: "no-store",
        });
        if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${config.libraryUrl}`);
        const data = await response.json();
        if (!data || !Array.isArray(data.monsters)) {
          throw new Error("library response missing monsters array");
        }
        state.monsters = data.monsters;
        state.fetchedAt = Date.now();
        state.lastError = null;
        rebuildIndex();
        try { bot.storage.set(cacheStorageKey, { monsters: state.monsters, fetchedAt: state.fetchedAt }); } catch (error) {}
        bot.log("fight estimator: library loaded", { count: state.monsters.length });
        return state.monsters;
      } catch (error) {
        state.lastError = error?.message || String(error);
        bot.log("fight estimator: library fetch failed", { error: state.lastError });
        throw error;
      } finally {
        state.inFlightPromise = null;
      }
    })();

    return state.inFlightPromise;
  }

  function findMonster(name) {
    if (!name) return null;
    const key = String(name).toLowerCase();
    if (state.monstersByKey) {
      const fromLibrary = state.monstersByKey.get(key);
      if (fromLibrary) return { ...fromLibrary, __source: "library" };
    }
    const wikiEntry = state.wikiCache[key];
    if (wikiEntry?.monster) return { ...wikiEntry.monster, __source: "wiki" };
    return null;
  }

  function extractInfoboxBlock(wikitext) {
    if (!wikitext || typeof wikitext !== "string") return null;
    const match = wikitext.match(/\{\{\s*Infobox[_\s]+Creature/i);
    if (!match) return null;
    const start = match.index;
    let depth = 0;
    for (let i = start; i < wikitext.length - 1; i += 1) {
      if (wikitext[i] === "{" && wikitext[i + 1] === "{") { depth += 1; i += 1; continue; }
      if (wikitext[i] === "}" && wikitext[i + 1] === "}") {
        depth -= 1;
        if (depth === 0) return wikitext.slice(start, i + 2);
        i += 1;
      }
    }
    return null;
  }

  function parseInfoboxParams(block) {
    if (!block) return {};
    const inside = block.replace(/^\{\{[^|]*\|/, "").replace(/\}\}\s*$/, "");
    const params = {};
    let depth = 0;
    let buf = "";
    for (let i = 0; i < inside.length; i += 1) {
      const ch = inside[i];
      const next = inside[i + 1];
      if (ch === "{" && next === "{") { depth += 1; buf += "{{"; i += 1; continue; }
      if (ch === "}" && next === "}") { depth -= 1; buf += "}}"; i += 1; continue; }
      if (ch === "[" && next === "[") { depth += 1; buf += "[["; i += 1; continue; }
      if (ch === "]" && next === "]") { depth -= 1; buf += "]]"; i += 1; continue; }
      if (ch === "|" && depth === 0) {
        absorbParam(buf, params);
        buf = "";
        continue;
      }
      buf += ch;
    }
    absorbParam(buf, params);
    return params;
  }

  function absorbParam(chunk, target) {
    const equalsIndex = chunk.indexOf("=");
    if (equalsIndex < 0) return;
    const key = chunk.slice(0, equalsIndex).trim().toLowerCase();
    const value = chunk.slice(equalsIndex + 1).trim();
    if (key) target[key] = value;
  }

  function stripWikilinks(text) {
    return String(text || "")
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
      .replace(/\[\[([^\]]+)\]\]/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/'''?/g, "")
      .trim();
  }

  function parseWikiAttacks(rawAbilities) {
    if (!rawAbilities) return [];
    const out = [];
    const text = String(rawAbilities);
    const attackRegex = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*(?:\(([^)]*)\))?/g;
    let m;
    while ((m = attackRegex.exec(text)) !== null) {
      const name = stripWikilinks(m[1]);
      const inside = (m[2] || "").trim();
      const rangeMatch = inside.match(/(\d+)\s*-\s*(\d+)/);
      const min = rangeMatch ? Number(rangeMatch[1]) : null;
      const max = rangeMatch ? Number(rangeMatch[2]) : null;
      const elementMatch = inside.match(/\b(physical|fire|energy|earth|ice|holy|death|drown|life ?drain|mana ?drain)\b/i);
      out.push({
        name,
        min,
        max,
        element: elementMatch ? elementMatch[1].toLowerCase().replace(/\s+/g, "") : null,
      });
    }
    return out;
  }

  function parseWikiImmunities(rawImm) {
    if (!rawImm) return {};
    const text = stripWikilinks(rawImm).toLowerCase();
    const elements = ["physical", "fire", "energy", "earth", "ice", "holy", "death", "drown", "lifedrain", "manadrain", "invisible", "paralyze"];
    const out = {};
    elements.forEach((el) => {
      if (text.includes(el)) out[el] = true;
    });
    return out;
  }

  function parseWikiMonsterFromWikitext(wikitext, name) {
    const block = extractInfoboxBlock(wikitext);
    if (!block) return null;
    const params = parseInfoboxParams(block);
    const hp = Number(params.hp || params.hitpoints || params.health);
    const exp = Number(params.exp || params.experience || params.xp);
    const armor = Number(params.armor || params.armour);
    const speed = Number(params.speed);
    const attacks = parseWikiAttacks(params.abilities || params.attacks || params.skills);
    const immunities = parseWikiImmunities(params.immune || params.immunities || params.immuneto);

    return {
      name: String(name).trim(),
      health: Number.isFinite(hp) ? hp : null,
      experience: Number.isFinite(exp) ? exp : null,
      armor: Number.isFinite(armor) ? armor : 0,
      speed: Number.isFinite(speed) ? speed : 0,
      attacks,
      immunities,
      loot: [],
    };
  }

  async function fetchWikiMonster(name, { force = false } = {}) {
    if (!config.enableWikiFallback) return null;
    const key = String(name || "").trim().toLowerCase();
    if (!key) return null;

    if (!force) {
      const cached = state.wikiCache[key];
      const cutoff = Date.now() - Math.max(60000, Number(config.wikiCacheTtlMs) || 1);
      if (cached && cached.fetchedAt > cutoff && cached.monster) {
        return cached.monster;
      }
    }

    if (state.wikiInFlight.has(key)) return state.wikiInFlight.get(key);

    const promise = (async () => {
      const titles = [name, name.replace(/\s+/g, "_")];
      let monster = null;
      for (const title of titles) {
        const url =
          String(config.wikiBaseUrl).replace(/\/$/, "") +
          "/api.php?action=parse&prop=wikitext&redirects=1&format=json&origin=*&page=" +
          encodeURIComponent(title);
        try {
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) continue;
          const data = await response.json();
          const wikitext = data?.parse?.wikitext?.["*"];
          if (!wikitext) continue;
          const parsed = parseWikiMonsterFromWikitext(wikitext, data?.parse?.title || name);
          if (parsed && parsed.health) {
            monster = parsed;
            break;
          }
        } catch (error) {
          bot.log("fight estimator: wiki fetch failed", { title, error: error?.message || error });
        }
      }

      if (monster) {
        state.wikiCache[key] = { monster, fetchedAt: Date.now() };
        persistWikiCache();
      }
      return monster;
    })();

    state.wikiInFlight.set(key, promise);
    try {
      return await promise;
    } finally {
      state.wikiInFlight.delete(key);
    }
  }

  async function ensureMonster(name) {
    let found = findMonster(name);
    if (found) return found;
    const wiki = await fetchWikiMonster(name);
    return wiki ? { ...wiki, __source: "wiki" } : null;
  }

  function searchMonsters(query, limit = 12) {
    if (!state.monsters) return [];
    const q = String(query || "").trim().toLowerCase();
    if (!q) {
      return state.monsters
        .slice()
        .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")))
        .slice(0, limit);
    }
    const matches = [];
    for (const monster of state.monsters) {
      const name = String(monster.name || "");
      if (!name) continue;
      const lower = name.toLowerCase();
      if (lower.startsWith(q)) {
        matches.push({ monster, score: 0, name });
      } else if (lower.includes(q)) {
        matches.push({ monster, score: 1, name });
      }
      if (matches.length >= limit * 4) break;
    }
    matches.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
    return matches.slice(0, limit).map((m) => m.monster);
  }

  function avgAttackDamage(attack) {
    if (!attack || typeof attack !== "object") return 0;
    const candidates = [
      [attack.min, attack.max],
      [attack.minDamage, attack.maxDamage],
      [attack.damageMin, attack.damageMax],
      [attack.dmgMin, attack.dmgMax],
    ];
    for (const [min, max] of candidates) {
      if (Number.isFinite(Number(min)) && Number.isFinite(Number(max))) {
        return (Math.abs(Number(min)) + Math.abs(Number(max))) / 2;
      }
    }
    const flat = [attack.damage, attack.value, attack.avg, attack.average];
    for (const v of flat) {
      if (Number.isFinite(Number(v))) return Math.abs(Number(v));
    }
    return 0;
  }

  function attackInterval(attack) {
    const cd = Number(attack?.cooldown ?? attack?.interval ?? attack?.cd ?? attack?.delay);
    if (Number.isFinite(cd) && cd > 0) {
      return cd >= 100 ? cd / 1000 : cd;
    }
    return 2;
  }

  function getAttackElement(attack) {
    const raw = String(attack?.element || attack?.type || attack?.damageType || attack?.school || "")
      .trim()
      .toLowerCase();
    return raw || null;
  }

  function isImmune(monster, element) {
    if (!element || !monster?.immunities) return false;
    const imm = monster.immunities;
    if (Array.isArray(imm)) return imm.map((e) => String(e).toLowerCase()).includes(element);
    if (typeof imm === "object") return !!imm[element];
    return false;
  }

  function damagePerSecond(attacker, defender) {
    const attacks = Array.isArray(attacker?.attacks) ? attacker.attacks : [];
    if (!attacks.length) {
      const hp = Number(attacker?.health) || 0;
      const exp = Number(attacker?.experience) || 0;
      return Math.max(0, Math.round((hp + exp * 3) / 200));
    }
    let total = 0;
    for (const atk of attacks) {
      const element = getAttackElement(atk);
      if (element && isImmune(defender, element)) continue;
      const avg = avgAttackDamage(atk);
      if (avg <= 0) continue;
      const armor = Number(defender?.armor) || 0;
      const mitigated = Math.max(0, avg - armor * 0.5);
      const interval = attackInterval(atk);
      total += mitigated / interval;
    }
    return total;
  }

  function simulate(nameA, nameB) {
    const a = findMonster(nameA);
    const b = findMonster(nameB);
    if (!a || !b) {
      return { error: !a ? `Unknown monster (try the Fight! button to check Tibia wiki too): ${nameA}` : `Unknown monster (try the Fight! button to check Tibia wiki too): ${nameB}` };
    }
    return simulateFromObjects(a, b);
  }

  function listImmunities(monster) {
    const imm = monster?.immunities;
    if (!imm) return [];
    if (Array.isArray(imm)) return imm.map(String);
    if (typeof imm === "object") {
      return Object.keys(imm).filter((k) => imm[k]);
    }
    return [];
  }

  function snapshot(monster, dps, ttk) {
    return {
      name: monster.name,
      health: monster.health,
      armor: monster.armor || 0,
      speed: monster.speed || 0,
      experience: monster.experience || 0,
      attackCount: Array.isArray(monster.attacks) ? monster.attacks.length : 0,
      immunities: listImmunities(monster),
      dps: Number(dps.toFixed(1)),
      ttkOpponentSec: Number.isFinite(ttk) ? Number(ttk.toFixed(1)) : null,
      source: monster.__source || "library",
    };
  }

  async function simulateAsync(nameA, nameB) {
    const [a, b] = await Promise.all([ensureMonster(nameA), ensureMonster(nameB)]);
    if (!a) return { error: `Unknown monster (not in Minibia library or Tibia wiki): ${nameA}` };
    if (!b) return { error: `Unknown monster (not in Minibia library or Tibia wiki): ${nameB}` };
    return simulateFromObjects(a, b);
  }

  function simulateFromObjects(a, b) {
    const dpsAB = damagePerSecond(a, b);
    const dpsBA = damagePerSecond(b, a);
    const hpA = Math.max(1, Number(a.health) || 1);
    const hpB = Math.max(1, Number(b.health) || 1);
    const ttkAB = dpsAB > 0 ? hpB / dpsAB : Number.POSITIVE_INFINITY;
    const ttkBA = dpsBA > 0 ? hpA / dpsBA : Number.POSITIVE_INFINITY;

    let winner;
    let winnerName;
    let loserName;
    let hpRemaining = 0;
    const reasons = [];

    if (!Number.isFinite(ttkAB) && !Number.isFinite(ttkBA)) {
      winner = "draw";
      reasons.push("Neither can damage the other (mutual immunity or zero attacks in the dataset).");
    } else if (ttkAB < ttkBA) {
      winner = "a"; winnerName = a.name; loserName = b.name;
      hpRemaining = Math.max(0, hpA - dpsBA * ttkAB);
      reasons.push(`${a.name} kills ${b.name} in ~${ttkAB.toFixed(1)}s; ${b.name} would have needed ~${Number.isFinite(ttkBA) ? ttkBA.toFixed(1) + "s" : "infinity"}.`);
    } else if (ttkBA < ttkAB) {
      winner = "b"; winnerName = b.name; loserName = a.name;
      hpRemaining = Math.max(0, hpB - dpsAB * ttkBA);
      reasons.push(`${b.name} kills ${a.name} in ~${ttkBA.toFixed(1)}s; ${a.name} would have needed ~${Number.isFinite(ttkAB) ? ttkAB.toFixed(1) + "s" : "infinity"}.`);
    } else {
      winner = "draw";
      reasons.push("Both reach 0 HP at the same time.");
    }

    if (a.armor || b.armor) {
      reasons.push(`Armor reduces incoming damage (${a.name}: ${a.armor || 0}, ${b.name}: ${b.armor || 0}).`);
    }
    const aImmList = listImmunities(a);
    const bImmList = listImmunities(b);
    if (aImmList.length) reasons.push(`${a.name} immune to: ${aImmList.join(", ")}.`);
    if (bImmList.length) reasons.push(`${b.name} immune to: ${bImmList.join(", ")}.`);

    if (a.__source === "wiki" || b.__source === "wiki") {
      reasons.push("Stats sourced from Tibia wiki where Minibia's library didn't have the creature; expect canonical Tibia numbers, not Minibia-tuned ones.");
    }

    return {
      a: snapshot(a, dpsAB, ttkAB),
      b: snapshot(b, dpsBA, ttkBA),
      winner,
      winnerName,
      loserName,
      hpRemaining: Math.round(hpRemaining),
      confidence: computeConfidence(ttkAB, ttkBA),
      reasons,
    };
  }

  function computeConfidence(ttkA, ttkB) {
    if (!Number.isFinite(ttkA) && !Number.isFinite(ttkB)) return "n/a";
    if (!Number.isFinite(ttkA)) return "decisive";
    if (!Number.isFinite(ttkB)) return "decisive";
    const ratio = Math.min(ttkA, ttkB) / Math.max(ttkA, ttkB);
    if (ratio < 0.5) return "decisive";
    if (ratio < 0.8) return "likely";
    if (ratio < 0.95) return "edge";
    return "coin flip";
  }

  function status() {
    return {
      monsterCount: state.monsters?.length || 0,
      fetchedAt: state.fetchedAt,
      lastError: state.lastError,
      cacheTtlMs: config.cacheTtlMs,
    };
  }

  function clearCache() {
    state.monsters = null;
    state.monstersByKey = null;
    state.fetchedAt = 0;
    try { bot.storage.remove(cacheStorageKey); } catch (error) {}
    return true;
  }

  loadCache();
  loadWikiCache();

  bot.fightEstimator = {
    fetchLibrary,
    findMonster,
    searchMonsters,
    simulate,
    simulateAsync,
    fetchWikiMonster,
    ensureMonster,
    status,
    clearCache,
    config,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installLootbagModule = function installLootbagModule(bot) {
  const configStorageKey = "minibiaCopilot.lootbag.config";

  const state = {
    running: false,
    timerId: null,
    lastDropAt: 0,
    lastDroppedName: null,
    droppedSinceStart: 0,
  };

  const config = Object.assign(
    {
      enabled: false,
      tickMs: 1500,
      dropCooldownMs: 350,
      maxDropsPerTick: 4,
      items: [],
    },
    bot.storage.get(configStorageKey, {})
  );

  if (!Array.isArray(config.items)) config.items = [];

  function persistConfig() {
    bot.storage.set(configStorageKey, { ...config });
  }

  function normalizeItemName(name) {
    return String(name || "").trim().toLowerCase();
  }

  function getEquipment() {
    return window.gameClient?.player?.equipment || null;
  }

  function getOpenContainers() {
    return Array.from(window.gameClient?.player?.__openedContainers || []);
  }

  function getItemDefinition(item) {
    if (!item) return null;
    const gc = window.gameClient;
    return (
      gc?.itemDefinitionsByCid?.[item.id] ||
      gc?.itemDefinitionsBySid?.[item.sid] ||
      gc?.itemDefinitions?.[item.id] ||
      null
    );
  }

  function getItemName(item) {
    const def = getItemDefinition(item);
    return String(def?.properties?.name || item?.name || "").trim();
  }

  function isMatchingLootItem(item) {
    if (!item) return false;
    const itemName = normalizeItemName(getItemName(item));
    if (!itemName) return false;
    const list = Array.isArray(config.items) ? config.items : [];
    for (const wanted of list) {
      const normalized = normalizeItemName(wanted);
      if (!normalized) continue;
      if (itemName === normalized) return true;
      if (itemName.startsWith(normalized + " ")) return true;
    }
    return false;
  }

  function getPlayerTile() {
    const player = window.gameClient?.player;
    if (!player) return null;
    const position = player.getPosition?.();
    if (!position) return null;
    if (typeof Position !== "function") return null;
    const tile = window.gameClient?.world?.getTileFromWorldPosition?.(
      new Position(position.x, position.y, position.z)
    );
    return tile || null;
  }

  function findMatchingItems(limit) {
    const out = [];
    const containers = getOpenContainers();
    for (const container of containers) {
      if (!container?.slots) continue;
      const slots = container.slots;
      for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
        const item = container.getSlotItem?.(slotIndex);
        if (!item) continue;
        if (!isMatchingLootItem(item)) continue;
        out.push({ container, slotIndex, item });
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  function dropItem(entry, tile, now = Date.now()) {
    if (!entry || !tile) return false;
    if (typeof ItemMovePacket !== "function") {
      bot.log("lootbag: ItemMovePacket unavailable");
      return false;
    }
    const item = entry.item;
    const count = (typeof item.getCount === "function" ? item.getCount() : item.count) || 1;
    const from = { which: entry.container, index: entry.slotIndex };
    const to = { which: tile, index: 0xFF };

    try {
      window.gameClient.send(new ItemMovePacket(from, to, count));
    } catch (error) {
      bot.log("lootbag: drop failed", { name: getItemName(item), error: error?.message || error });
      return false;
    }

    state.lastDropAt = now;
    state.lastDroppedName = getItemName(item);
    state.droppedSinceStart += 1;
    bot.log("lootbag: dropped item", {
      name: state.lastDroppedName,
      count,
      slot: entry.slotIndex,
    });
    return true;
  }

  function tick() {
    if (!state.running) return;

    try {
      if (!Array.isArray(config.items) || !config.items.length) return;

      const now = Date.now();
      if (now - state.lastDropAt < Math.max(0, Number(config.dropCooldownMs) || 0)) return;

      const player = window.gameClient?.player;
      if (!player) return;
      if (player.isInProtectionZone?.()) return;

      const tile = getPlayerTile();
      if (!tile) return;

      const maxDrops = Math.max(1, Math.min(8, Math.trunc(Number(config.maxDropsPerTick) || 4)));
      const candidates = findMatchingItems(maxDrops);
      if (!candidates.length) return;

      for (const candidate of candidates) {
        const dropped = dropItem(candidate, tile, Date.now());
        if (!dropped) break;
      }
    } catch (error) {
      bot.log("lootbag tick failed", error?.message || error);
    }
  }

  function start(overrides = {}) {
    Object.assign(config, overrides);
    config.enabled = true;
    persistConfig();
    if (state.running) {
      bot.log("lootbag already running");
      return false;
    }
    state.running = true;
    state.droppedSinceStart = 0;
    const interval = Math.max(500, Math.min(15000, Number(config.tickMs) || 1500));
    state.timerId = window.setInterval(tick, interval);
    bot.log("lootbag started", { interval, items: config.items.length });
    return true;
  }

  function stop(options = {}) {
    const persistEnabled = options.persistEnabled !== false;
    state.running = false;
    if (state.timerId != null) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
    if (persistEnabled) {
      config.enabled = false;
      persistConfig();
    }
    bot.log("lootbag stopped");
    return true;
  }

  function addItem(name, index) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return false;
    const key = trimmed.toLowerCase();
    const list = Array.isArray(config.items) ? config.items.slice() : [];
    if (list.some((existing) => existing.toLowerCase() === key)) return false;
    if (Number.isFinite(Number(index))) {
      const at = Math.max(0, Math.min(list.length, Math.trunc(Number(index))));
      list.splice(at, 0, trimmed);
    } else {
      list.push(trimmed);
    }
    updateConfig({ items: list });
    return true;
  }

  function removeItem(name) {
    const key = String(name || "").trim().toLowerCase();
    if (!key) return false;
    const list = Array.isArray(config.items) ? config.items : [];
    const next = list.filter((existing) => existing.toLowerCase() !== key);
    if (next.length === list.length) return false;
    updateConfig({ items: next });
    return true;
  }

  function getItems() {
    return Array.isArray(config.items) ? config.items.slice() : [];
  }

  function status() {
    return {
      running: state.running,
      config: { ...config },
      itemCount: config.items?.length || 0,
      lastDropAt: state.lastDropAt,
      lastDroppedName: state.lastDroppedName,
      droppedSinceStart: state.droppedSinceStart,
    };
  }

  function updateConfig(nextConfig = {}) {
    if (Object.prototype.hasOwnProperty.call(nextConfig, "items")) {
      const list = Array.isArray(nextConfig.items) ? nextConfig.items : [];
      const seen = new Set();
      nextConfig.items = [];
      list.forEach((name) => {
        const trimmed = String(name || "").trim();
        const key = trimmed.toLowerCase();
        if (trimmed && !seen.has(key)) {
          seen.add(key);
          nextConfig.items.push(trimmed);
        }
      });
    }
    if (Object.prototype.hasOwnProperty.call(nextConfig, "tickMs")) {
      nextConfig.tickMs = Math.max(500, Math.min(15000, Math.trunc(Number(nextConfig.tickMs) || config.tickMs || 1500)));
    }
    if (Object.prototype.hasOwnProperty.call(nextConfig, "maxDropsPerTick")) {
      nextConfig.maxDropsPerTick = Math.max(1, Math.min(8, Math.trunc(Number(nextConfig.maxDropsPerTick) || config.maxDropsPerTick || 4)));
    }

    Object.assign(config, nextConfig);
    persistConfig();

    if (state.running && Object.prototype.hasOwnProperty.call(nextConfig, "tickMs")) {
      if (state.timerId != null) {
        window.clearInterval(state.timerId);
      }
      state.timerId = window.setInterval(tick, config.tickMs);
    }

    bot.log("lootbag config updated", { items: config.items.length, tickMs: config.tickMs });
    return { ...config };
  }

  function dropNow() {
    const wasRunning = state.running;
    state.running = true;
    try { tick(); } finally { state.running = wasRunning; }
  }

  bot.addCleanup(() => {
    if (state.timerId != null) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
  });

  if (config.enabled) start();

  bot.lootbag = {
    start,
    stop,
    status,
    updateConfig,
    addItem,
    removeItem,
    getItems,
    dropNow,
    config,
  };
};
window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installPanel = function installPanel(bot) {
  const panelPositionKey = "minibiaCopilot.ui.panelPosition";
  const panelCollapsedKey = "minibiaCopilot.ui.panelCollapsed";

  function destroy() {
    document.getElementById("minibia-copilot-panel")?.remove();
    document.getElementById("minibia-copilot-style")?.remove();
  }

  function savePanelPosition(position, key = panelPositionKey) {
    bot.storage.set(key, position);
  }

  function getSavedPanelPosition(key = panelPositionKey) {
    return bot.storage.get(key, null);
  }

  function savePanelCollapsed(collapsed) {
    bot.storage.set(panelCollapsedKey, !!collapsed);
  }

  function getSavedPanelCollapsed() {
    return !!bot.storage.get(panelCollapsedKey, false);
  }

  function refreshHomeLabel() {
    const homeLabel = document.getElementById("minibia-copilot-home");
    if (!homeLabel) return;

    const home = bot.pz?.getHomePz?.();
    homeLabel.textContent = home
      ? `Panic Runner Home: ${home.x}, ${home.y}, ${home.z}`
      : "Panic Runner Home: not set";
  }

  function refreshPanicStatus() {
    const unknownToggle = document.getElementById("minibia-copilot-panic-unknown");
    const healthToggle = document.getElementById("minibia-copilot-panic-health");
    const returnToggle = document.getElementById("minibia-copilot-panic-return");
    const status = bot.panic?.status?.();

    if (unknownToggle) {
      unknownToggle.checked = !!status?.config?.unknownPlayerEnabled;
    }

    if (healthToggle) {
      healthToggle.checked = !!status?.config?.healthLossEnabled;
    }

    if (returnToggle) {
      returnToggle.checked = !!status?.config?.returnToOriginEnabled;
    }
  }

  function refreshXrayStatus() {
    const status = bot.xray?.status?.();
    const me = status?.playerPosition || null;
    const radarToggle = document.getElementById("minibia-copilot-xray-radar-enabled");
    const alertsToggle = document.getElementById("minibia-copilot-xray-player-alerts");
    const radarLabel = document.getElementById("minibia-copilot-xray-radar-status");
    if (radarToggle) radarToggle.checked = !!status?.radarRunning;
    if (alertsToggle) alertsToggle.checked = !!status?.config?.playerAlertsEnabled;
    if (radarLabel) {
      const count = status?.battleListCreatures?.length ?? 0;
      const mode = status?.battleListWindowVisible ? "Battle abierta" : "Battle cerrada";
      radarLabel.textContent = `${status?.radarRunning ? "Radar activo" : "Radar inactivo"} · ${count} entradas · ${mode}`;
    }
    const overlayButton = document.getElementById("minibia-copilot-xray-overlay-toggle");
    const overlayLabel = document.getElementById("minibia-copilot-xray-overlay-status");
    const floorSelect = document.getElementById("minibia-copilot-xray-floor-select");
    const formatFloorOffset = (floor) => {
      if (!me || floor == null) return null;
      const offset = me.z - floor;
      return offset === 0 ? "0" : offset > 0 ? `+${offset}` : `${offset}`;
    };

    if (overlayButton) {
      overlayButton.textContent = !status?.dataAvailable
        ? "X-Ray sin coordenadas"
        : (status?.config?.overlayEnabled ? "Disable Overlay" : "Enable Overlay");
      overlayButton.disabled = !status?.dataAvailable;
    }
    if (overlayLabel) {
      const active = status?.overlayRunning ? "on" : "off";
      const floorLabel = status?.config?.selectedFloor == null
        ? "all floors" : formatFloorOffset(status.config.selectedFloor) ?? "?";
      const source = status?.dataSource || "unavailable";
      const count = status?.visibleCreatures?.length ?? 0;
      overlayLabel.textContent = !status?.dataAvailable
        ? `X-Ray sin coordenadas (${source}) · Battle ${status?.battleListWindowVisible ? 'abierta' : 'cerrada'}: ${status?.battleListCreatures?.length ?? 0} entradas en DOM${!status?.battleListWindowVisible ? (status?.battleListUpdatesWhileHiddenConfirmed ? ' · cambios detectados' : ' · actualización sin verificar') : ''}`
        : `Overlay: ${active} · ${floorLabel} · ${count} criaturas · ${source}`;
      if (status?.dataError) overlayLabel.textContent += ` · ${status.dataError}`;
    }
    if (floorSelect) {
      const floors = Array.from(new Set([
        ...(status?.visibleCreatures || []),
        ...(status?.overlayCreatures || []),
      ].map(c => c?.position?.z).filter(Number.isInteger))).sort((a, b) => a - b);
      const selected = status?.config?.selectedFloor;
      if (selected != null && !floors.includes(selected)) floors.push(selected);
      floors.sort((a, b) => a - b);
      floorSelect.replaceChildren();
      const all = document.createElement("option");
      all.value = "all";
      all.textContent = "All floors";
      floorSelect.appendChild(all);
      floors.forEach(floor => {
        const option = document.createElement("option");
        option.value = String(floor);
        option.textContent = formatFloorOffset(floor) ?? String(floor);
        floorSelect.appendChild(option);
      });
      floorSelect.value = selected == null ? "all" : String(selected);
    }
  }

  function renderTrustedNames() {
    const list = document.getElementById("minibia-copilot-panic-trusted-list");
    if (!list) return;

    const trustedNames = bot.panic?.config?.trustedNames || [];
    list.innerHTML = "";

    if (!trustedNames.length) {
      const empty = document.createElement("div");
      empty.className = "mc-small-note";
      empty.textContent = "No trusted names saved.";
      list.appendChild(empty);
      return;
    }

    trustedNames.forEach((name, index) => {
      const row = document.createElement("div");
      row.className = "mc-list-row";

      const label = document.createElement("span");
      label.textContent = name;

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "mc-small-button";
      removeButton.textContent = "Remove";
      removeButton.addEventListener("click", () => {
        const nextNames = trustedNames.filter((_, currentIndex) => currentIndex !== index);
        bot.panic.updateConfig({ trustedNames: nextNames });
        renderTrustedNames();
      });

      row.appendChild(label);
      row.appendChild(removeButton);
      list.appendChild(row);
    });
  }

  function renderGameMasterNames() {
    const list = document.getElementById("minibia-copilot-panic-gm-list");
    if (!list) return;

    const gameMasterNames = bot.panic?.config?.gameMasterNames || [];
    list.innerHTML = "";

    if (!gameMasterNames.length) {
      const empty = document.createElement("div");
      empty.className = "mc-small-note";
      empty.textContent = "No game master names saved.";
      list.appendChild(empty);
      return;
    }

    gameMasterNames.forEach((name, index) => {
      const row = document.createElement("div");
      row.className = "mc-list-row";

      const label = document.createElement("span");
      label.textContent = name;

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "mc-small-button";
      removeButton.textContent = "Remove";
      removeButton.addEventListener("click", () => {
        const nextNames = gameMasterNames.filter((_, currentIndex) => currentIndex !== index);
        bot.panic.updateConfig({ gameMasterNames: nextNames });
        renderGameMasterNames();
      });

      row.appendChild(label);
      row.appendChild(removeButton);
      list.appendChild(row);
    });
  }

  function refreshRuneStatus() {
    const runeToggle = document.getElementById("minibia-copilot-rune-enabled");
    const statusLabel = document.getElementById("minibia-copilot-rune-status");
    const status = bot.rune?.status?.();
    if (runeToggle) runeToggle.checked = !!status?.running;
    if (statusLabel) {
      const stats = status?.stats;
      const mana = stats?.manaPercent;
      const values = `MP ${mana == null ? "?" : Math.round(mana)}%`;
      statusLabel.textContent = status?.lastError
        ? `Error: ${status.lastError}`
        : (status?.running ? `Entrenando · ${values}` : `Inactivo · ${values}`);
    }
  }

  function refreshAutoEatStatus() {
    const toggle = document.getElementById("minibia-copilot-auto-eat-enabled");
    const label = document.getElementById("minibia-copilot-auto-eat-status");
    const status = bot.eat?.status?.();
    if (toggle) toggle.checked = !!status?.running;
    if (!label) return;
    const food = status?.foodRaw ?? "no visible";
    const mode = status?.running ? "Activo" : "Inactivo";
    const wait = status?.waitingForFoodReset ? " · esperando que Food aumente" : "";
    label.textContent = `${mode} · Food: ${food}${wait}` +
      (status?.lastError ? ` · ${status.lastError}` : "");
  }

  function refreshAutoHealStatus() {
    const autoHealToggle = document.getElementById("minibia-copilot-auto-heal-enabled");
    const statusLabel = document.getElementById("minibia-copilot-auto-heal-status");
    const status = bot.heal?.status?.();

    if (autoHealToggle) autoHealToggle.checked = !!status?.running && !status?.monitorOnly;
    if (!statusLabel) return;

    const hp = status?.stats?.hp;
    const mana = status?.stats?.manaPercent;
    const hpLabel = hp ? `${hp.current}/${hp.max} (${((hp.current / hp.max) * 100).toFixed(1)}%)` : "sin datos";
    const manaLabel = Number.isFinite(mana) ? `${mana}%` : "sin datos";
    const mode = !status?.running ? "Detenido" : status.monitorOnly ? "Solo monitor" : "Activo";
    const name = status?.stats?.name || "Sin personaje identificado";
    const normalType = status?.detectedHealType === "spell" ? "Magia" :
      status?.detectedHealType === "potion" ? "Ítem" : "sin identificar";
    const urgent = status?.config?.priorityHealEnabled
      ? ` | PRIORITARIA F${status.config.priorityHotbarSlot} al ${status.config.priorityHpPercent}%`
      : "";
    const lastRule = status?.lastAction?.rule
      ? ` | Última: ${status.lastAction.rule === "priority" ? "Prioritaria" : "Normal"} F${status.lastAction.slot}`
      : "";
    statusLabel.textContent = `${mode} | ${name} | HP: ${hpLabel} | Maná: ${manaLabel} | Normal F${status?.config?.hpHotbarSlot ?? 1} al ${status?.config?.minHpPercent ?? 60}% (${normalType})${urgent}${lastRule}` +
      (status?.lastError ? ` | Error: ${status.lastError}` : "");
  }

  function refreshAutoInvisibleStatus() {
    const autoInvisibleToggle = document.getElementById("minibia-copilot-auto-invisible-enabled");
    if (!autoInvisibleToggle) return;

    autoInvisibleToggle.checked = !!bot.invisible?.status?.().running;
  }

  function refreshAutoMagicShieldStatus() {
    const autoMagicShieldToggle = document.getElementById("minibia-copilot-auto-magic-shield-enabled");
    if (!autoMagicShieldToggle) return;

    autoMagicShieldToggle.checked = !!bot.magicShield?.status?.().running;
  }

  function refreshAutoAttackStatus() {
    const autoAttackToggle = document.getElementById("minibia-copilot-auto-attack-enabled");
    if (!autoAttackToggle) return;

    autoAttackToggle.checked = !!bot.attack?.status?.().running;
  }

  function refreshCaveStatus() {
    const statusLabel = document.getElementById("minibia-copilot-cave-status");
    const startButton = document.getElementById("minibia-copilot-cave-start");
    const stopButton = document.getElementById("minibia-copilot-cave-stop");
    const route = bot.cave?.getRoute?.() || [];
    const status = bot.cave?.status?.();

    if (statusLabel) {
      if (!route.length) {
        statusLabel.textContent = "Status: no waypoints";
      } else if (status?.running) {
        const waypointNumber = (status.currentIndex ?? 0) + 1;
        const distanceLabel =
          Number.isFinite(status?.distanceToWaypoint) && status.distanceToWaypoint >= 0
            ? `, dist ${status.distanceToWaypoint}`
            : "";
        const pausedTag = status.userPaused ? " — PAUSED" : "";
        statusLabel.textContent = `Status: running (${waypointNumber}/${route.length}${distanceLabel})${pausedTag}`;
      } else {
        statusLabel.textContent = `Status: idle (${route.length} waypoint${route.length === 1 ? "" : "s"})`;
      }
    }

    if (startButton) {
      startButton.disabled = !route.length || !!status?.running;
    }

    if (stopButton) {
      stopButton.disabled = !status?.running;
    }
  }

  function refreshCavePresetControls() {
    const select = document.getElementById("minibia-copilot-cave-preset-select");
    const label = document.getElementById("minibia-copilot-cave-preset-status");
    const deleteButton = document.getElementById("minibia-copilot-cave-preset-delete");
    const status = bot.cave?.status?.();
    const presetNames = status?.presetNames || bot.cave?.getPresetNames?.() || [];
    const activePresetName = status?.activePresetName || bot.cave?.getActivePresetName?.() || "Default";

    if (select) {
      const previousValue = select.value;
      select.innerHTML = "";

      if (!presetNames.length) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "No saved presets";
        select.appendChild(option);
        select.disabled = true;
      } else {
        presetNames.forEach((name) => {
          const option = document.createElement("option");
          option.value = name;
          option.textContent = name;
          select.appendChild(option);
        });
        select.disabled = false;
        const nextValue = presetNames.includes(activePresetName) ? activePresetName : previousValue;
        if (nextValue) {
          select.value = nextValue;
        }
      }
    }

    if (label) {
      label.textContent = presetNames.length
        ? `Preset: ${activePresetName} (${presetNames.length} saved)`
        : `Preset: ${activePresetName}`;
    }

    if (deleteButton) {
      deleteButton.disabled = !presetNames.length || !select?.value;
    }
  }

  function refreshCaveClosestStatus() {
    const label = document.getElementById("minibia-copilot-cave-closest");
    if (!label) return;

    const position = bot.getPlayerPosition?.();
    const route = bot.cave?.getRoute?.() || [];

    if (!position) {
      label.textContent = "Closest start: current position unavailable";
      return;
    }

    if (!route.length) {
      label.textContent = "Closest start: no waypoints";
      return;
    }

    const closestIndex = bot.cave?.findClosestWaypointIndex?.(position) ?? 0;
    const waypoint = route[closestIndex];

    if (!waypoint) {
      label.textContent = "Closest start: unavailable";
      return;
    }

    label.textContent = `Closest start: ${closestIndex + 1}. ${waypoint.x}, ${waypoint.y}, ${waypoint.z}`;
  }

  function refreshCaveTransitionStatus() {
    const label = document.getElementById("minibia-copilot-cave-transition-status");
    if (!label) return;

    const transitions = bot.cave?.getTransitions?.() || [];
    if (!transitions.length) {
      label.textContent = "Transitions learned: none";
      return;
    }

    const latest = transitions
      .slice()
      .sort((a, b) => Number(b?.lastSeenAt || 0) - Number(a?.lastSeenAt || 0))[0];

    if (!latest?.from || !latest?.to) {
      label.textContent = `Transitions learned: ${transitions.length}`;
      return;
    }

    const extra = transitions.length > 1 ? ` (+${transitions.length - 1} more)` : "";
    label.textContent =
      `Transitions learned: ${latest.from.x}, ${latest.from.y}, ${latest.from.z} -> ` +
      `${latest.to.x}, ${latest.to.y}, ${latest.to.z}${extra}`;
  }

  function refreshEquipRingStatus() {
    const equipRingToggle = document.getElementById("minibia-copilot-equip-ring-enabled");
    if (!equipRingToggle) return;

    equipRingToggle.checked = !!bot.equipRing?.status?.().running;
  }

  const tabStorageKey = "minibiaCopilot.ui.activeTab";
  const defaultTab = "status";
  const moduleSummaryDefs = [
    { key: "heal",        label: "Heal",   getRunning: () => !!bot.heal?.status?.().running },
    { key: "attack",      label: "Attack", getRunning: () => !!bot.attack?.status?.().running },
    { key: "rune",        label: "Rune",   getRunning: () => !!bot.rune?.status?.().running },
    { key: "eat",         label: "Eat",    getRunning: () => !!bot.eat?.status?.().running },
    { key: "invisible",   label: "Invis",  getRunning: () => !!bot.invisible?.status?.().running },
    { key: "shield",      label: "Shield", getRunning: () => !!bot.magicShield?.status?.().running },
    { key: "ring",        label: "Ring",   getRunning: () => !!bot.equipRing?.status?.().running },
    { key: "amulet",      label: "Amulet", getRunning: () => !!bot.equipAmulet?.status?.().running },
    { key: "cave",        label: "Cave",   getRunning: () => !!bot.cave?.status?.().running },
    { key: "talk",        label: "Talk",   getRunning: () => !!bot.talk?.status?.().running },
    { key: "mw",          label: "MW",     getRunning: () => !!bot.magicWall?.status?.().running },
    { key: "hunt",        label: "Hunt",   getRunning: () => !!bot.hunt?.status?.().lastInfo?.active },
  ];

  function activateTab(name) {
    const panel = document.getElementById("minibia-copilot-panel");
    if (!panel) return;
    const buttons = panel.querySelectorAll(".mc-tab-button");
    const panes = panel.querySelectorAll(".mc-tab-pane");
    let matched = false;
    buttons.forEach((button) => {
      const isActive = button.dataset.tab === name;
      button.dataset.active = isActive ? "true" : "false";
      if (isActive) matched = true;
    });
    panes.forEach((pane) => {
      pane.hidden = pane.dataset.tab !== name;
    });
    if (!matched) return;
    try { bot.storage.set(tabStorageKey, name); } catch (error) {}
  }

  function refreshPlayerSnapshot() {
    const snapshot = bot.getPlayerSnapshot?.();
    const hpEl = document.getElementById("minibia-copilot-snapshot-hp");
    const manaEl = document.getElementById("minibia-copilot-snapshot-mana");
    const levelEl = document.getElementById("minibia-copilot-snapshot-level");
    if (hpEl) {
      const cur = snapshot?.health;
      const max = snapshot?.maxHealth;
      hpEl.textContent = cur != null && max != null ? `${cur}/${max}` : (cur != null ? String(cur) : "—");
    }
    if (manaEl) {
      const cur = snapshot?.mana;
      const max = snapshot?.maxMana;
      manaEl.textContent = cur != null && max != null ? `${cur}/${max}` : (cur != null ? String(cur) : "—");
    }
    if (levelEl) {
      levelEl.textContent = snapshot?.level != null ? String(snapshot.level) : "—";
    }
  }

  function refreshStatusPillbar() {
    // Pillbar replaced by hero image. Kept as no-op so existing callers
    // (initial render + 1s snapshot timer) don't need rewiring.
  }

  function formatNumber(value) {
    if (value == null || !Number.isFinite(Number(value))) return "—";
    const n = Number(value);
    if (Math.abs(n) >= 1000000) return (n / 1000000).toFixed(2) + "M";
    if (Math.abs(n) >= 1000) return (n / 1000).toFixed(1) + "k";
    return String(Math.round(n));
  }

  function formatElapsed(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
    if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
    return `${s}s`;
  }

  function refreshHuntStatus() {
    const status = bot.hunt?.status?.();
    const info = status?.lastInfo;
    const statusLabel = document.getElementById("minibia-copilot-hunt-status");
    const stats = document.getElementById("minibia-copilot-hunt-stats");
    const topMonster = document.getElementById("minibia-copilot-hunt-top-monster");
    const topLoot = document.getElementById("minibia-copilot-hunt-top-loot");
    const autoPoll = document.getElementById("minibia-copilot-hunt-autopoll");

    if (autoPoll && document.activeElement !== autoPoll) {
      autoPoll.checked = !!status?.config?.autoPoll;
    }

    if (statusLabel) {
      if (!info) {
        statusLabel.textContent = "Status: no data (click Refresh)";
      } else if (!info.active) {
        statusLabel.textContent = "Status: no active session (click Start)";
      } else if (info.paused) {
        statusLabel.textContent = `Status: paused (${formatElapsed(info.elapsedMs)})`;
      } else {
        statusLabel.textContent = `Status: running (${formatElapsed(info.elapsedMs)})`;
      }
    }

    if (stats) {
      const shouldShow = !!info?.active;
      stats.hidden = !shouldShow;
      if (shouldShow) {
        stats.querySelector('[data-key="elapsed"]').textContent = formatElapsed(info.elapsedMs);
        stats.querySelector('[data-key="xpPerHour"]').textContent = formatNumber(info.xpPerHour);
        stats.querySelector('[data-key="goldPerHour"]').textContent = formatNumber(info.goldPerHour);
        stats.querySelector('[data-key="killsPerHour"]').textContent = formatNumber(info.killsPerHour);
        stats.querySelector('[data-key="xp"]').textContent = formatNumber(info.xp);
        stats.querySelector('[data-key="gold"]').textContent = formatNumber(info.gold);
      }
    }

    if (topMonster) {
      const monsters = Array.isArray(info?.monsters) ? info.monsters.slice().sort((a, b) => (b.count || 0) - (a.count || 0)) : [];
      if (!monsters.length) {
        topMonster.textContent = "Top kill: —";
      } else {
        const top3 = monsters.slice(0, 3).map((m) => `${m.name} ${formatNumber(m.count)}`).join(", ");
        topMonster.textContent = `Top kills: ${top3}`;
      }
    }

    if (topLoot) {
      const loot = Array.isArray(info?.loot) ? info.loot.slice().sort((a, b) => (b.count || 0) - (a.count || 0)) : [];
      if (!loot.length) {
        topLoot.textContent = "Top loot: —";
      } else {
        const top3 = loot.slice(0, 3).map((l) => `${l.name} ${formatNumber(l.count)}`).join(", ");
        topLoot.textContent = `Top loot: ${top3}`;
      }
    }
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatRelativeTime(ms) {
    const diff = Math.max(0, Date.now() - ms);
    if (diff < 60000) return Math.round(diff / 1000) + "s ago";
    if (diff < 3600000) return Math.round(diff / 60000) + "m ago";
    return Math.round(diff / 3600000) + "h ago";
  }

  const trackerSubtabStorageKey = "minibiaCopilot.ui.trackerSubtab";
  let activeTrackerSubtab = String(bot.storage.get(trackerSubtabStorageKey, "enemy") || "enemy");
  if (activeTrackerSubtab !== "enemy" && activeTrackerSubtab !== "friendly") {
    activeTrackerSubtab = "enemy";
  }

  function setTrackerSubtab(name) {
    const next = name === "friendly" ? "friendly" : "enemy";
    if (next === activeTrackerSubtab) return;
    activeTrackerSubtab = next;
    try { bot.storage.set(trackerSubtabStorageKey, next); } catch (error) {}
    refreshTrackerStatus();
  }

  function refreshTrackerStatus() {
    const status = bot.tracker?.status?.();
    if (!status) return;

    const enabledInput = document.getElementById("minibia-copilot-tracker-enabled");
    const intervalInput = document.getElementById("minibia-copilot-tracker-interval");
    const statusLabel = document.getElementById("minibia-copilot-tracker-status");
    const list = document.getElementById("minibia-copilot-tracker-list");
    const listLabel = document.getElementById("minibia-copilot-tracker-list-label");
    const deathsLabel = document.getElementById("minibia-copilot-tracker-deaths-label");
    const deathsList = document.getElementById("minibia-copilot-tracker-deaths");
    const subtabsHost = document.getElementById("minibia-copilot-tracker-subtabs");

    if (subtabsHost) {
      subtabsHost.querySelectorAll(".mc-subtab-button").forEach((button) => {
        button.dataset.active = (button.dataset.subtab === activeTrackerSubtab) ? "true" : "false";
      });
    }

    if (enabledInput && document.activeElement !== enabledInput) {
      enabledInput.checked = !!status.running;
    }
    if (intervalInput && document.activeElement !== intervalInput) {
      intervalInput.value = String(Math.round((Number(status.config?.pollIntervalMs) || 120000) / 1000));
    }
    if (statusLabel) {
      if (status.lastError) {
        statusLabel.textContent = "Status: error — " + String(status.lastError).slice(0, 80);
      } else if (status.pollInFlight) {
        statusLabel.textContent = "Status: fetching…";
      } else if (status.running) {
        const seen = status.onlineCount ? `${status.onlineCount} online site-wide` : "no online data yet";
        const lastAt = status.lastPollAt ? formatRelativeTime(status.lastPollAt) : "never";
        statusLabel.textContent = `Status: running (${seen}, last ${lastAt})`;
      } else {
        statusLabel.textContent = "Status: idle";
      }
    }

    const isEnemyTab = activeTrackerSubtab === "enemy";
    const sectionDetails = isEnemyTab ? (status.enemyDetails || []) : (status.friendlyDetails || []);
    const sectionDeaths = isEnemyTab ? (status.enemyDeaths || []) : (status.friendlyDeaths || []);
    const oppositeCategoryLabel = isEnemyTab ? "Friendly" : "Enemy";

    if (listLabel) {
      listLabel.textContent = isEnemyTab ? "Tracked Enemies" : "Tracked Friendlies";
    }
    if (deathsLabel) {
      deathsLabel.textContent = isEnemyTab
        ? "Recent Enemy Deaths (last 30 min)"
        : "Recent Friendly Deaths (last 30 min)";
    }

    if (list) {
      if (!sectionDetails.length) {
        list.innerHTML = `<div class="mc-small-note">No ${isEnemyTab ? "enemies" : "friendlies"} tracked yet. Add a name above.</div>`;
      } else {
        list.innerHTML = sectionDetails.map((player) => {
          const name = player.name;
          const online = status.online.includes(name);
          const levelPart = player.level != null ? `lvl ${escapeHtml(player.level)}` : "";
          const vocationPart = player.vocation ? escapeHtml(player.vocation) : "";
          const metaParts = [levelPart, vocationPart].filter(Boolean);
          const metaText = metaParts.length ? `<span class="mc-tracked-meta">${metaParts.join(" · ")}</span>` : "";
          return (
            `<div class="mc-tracked-row" data-name="${escapeHtml(name)}">` +
              `<span class="mc-tracked-name">` +
                `<span class="mc-tracked-dot" data-online="${online ? "true" : "false"}"></span>` +
                `<span class="mc-tracked-name-text">` +
                  `<span>${escapeHtml(name)}</span>` +
                  metaText +
                `</span>` +
              `</span>` +
              `<span class="mc-tracked-actions">` +
                `<button type="button" class="mc-small-button" data-tracker-swap="${escapeHtml(name)}" title="Move to ${oppositeCategoryLabel}">⇄</button>` +
                `<button type="button" class="mc-small-button" data-tracker-remove="${escapeHtml(name)}" title="Remove">✕</button>` +
              `</span>` +
            `</div>`
          );
        }).join("");
      }
    }

    if (deathsList) {
      if (!sectionDeaths.length) {
        deathsList.innerHTML = `<div class="mc-death-row-empty">No ${isEnemyTab ? "enemy" : "friendly"} deaths in the last 30 minutes.</div>`;
      } else {
        deathsList.innerHTML = sectionDeaths.map((death) => {
          const when = new Date(death.at);
          const time = when.toTimeString().slice(0, 5);
          const rel = formatRelativeTime(death.at);
          const levelTag = death.level != null ? ` (lvl ${escapeHtml(death.level)})` : "";
          return (
            `<div class="mc-death-row">` +
              `<div class="mc-death-head">` +
                `<span>${escapeHtml(death.name)}${levelTag}</span>` +
                `<span>${escapeHtml(time)} · ${escapeHtml(rel)}</span>` +
              `</div>` +
              `<div class="mc-death-body">${escapeHtml(death.description || "")}</div>` +
            `</div>`
          );
        }).join("");
      }
    }
  }

  function ensureTrackerToastContainer() {
    let host = document.getElementById("minibia-copilot-tracker-toasts");
    if (host) {
      positionTrackerToastContainer(host);
      return host;
    }
    host = document.createElement("div");
    host.id = "minibia-copilot-tracker-toasts";
    document.body.appendChild(host);
    positionTrackerToastContainer(host);
    bot.addCleanup(() => host?.remove());
    return host;
  }

  function positionTrackerToastContainer(host) {
    const canvas = window.gameClient?.renderer?.screen?.canvas;
    const rect = canvas?.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0) {
      host.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
      host.style.top = `${Math.round(rect.top + 8)}px`;
      host.style.transform = "translateX(-50%)";
      host.style.right = "auto";
    } else {
      host.style.left = "50%";
      host.style.top = "16px";
      host.style.transform = "translateX(-50%)";
      host.style.right = "auto";
    }
  }

  function showTrackerNotification(type, name, info) {
    const host = ensureTrackerToastContainer();
    const tone = type === "death" ? "death" : (type === "alpha" ? "alpha" : "login");
    const node = document.createElement("div");
    node.className = "mc-toast";
    node.dataset.tone = tone;

    if (tone === "death") {
      const cause = info?.description ? escapeHtml(info.description) : "an unknown cause";
      const levelTag = info?.level != null ? ` (lvl ${escapeHtml(info.level)})` : "";
      node.innerHTML =
        `<div><span class="mc-toast-name">${escapeHtml(name)}${levelTag}</span> has died by ${cause}</div>`;
    } else if (tone === "alpha") {
      const distanceText = info?.distance != null
        ? ` (${escapeHtml(info.distance)} sqm)`
        : "";
      node.innerHTML =
        `<div><span class="mc-toast-name">${escapeHtml(name)}</span> spotted nearby${distanceText}</div>`;
    } else {
      node.innerHTML =
        `<div><span class="mc-toast-name">${escapeHtml(name)}</span> has Logged in</div>`;
    }

    host.appendChild(node);
    positionTrackerToastContainer(host);

    const ttlByTone = { death: 12000, alpha: 10000, login: 8000 };
    const ttl = ttlByTone[tone] || 8000;
    window.setTimeout(() => {
      node.classList.add("mc-toast-leaving");
      window.setTimeout(() => node.remove(), 240);
    }, ttl);
  }

  function ensureFightModal() {
    let modal = document.getElementById("minibia-copilot-fight-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "minibia-copilot-fight-modal";
    modal.innerHTML = `
      <div class="mc-fight-dialog" role="dialog" aria-modal="true">
        <div class="mc-fight-head">
          <h3 class="mc-fight-title">Monster Matchup</h3>
          <button type="button" id="minibia-copilot-fight-close" aria-label="Close">✕</button>
        </div>
        <div class="mc-fight-pickers">
          <input type="text" id="minibia-copilot-fight-a" list="minibia-copilot-fight-datalist" placeholder="Monster A (e.g. Ferumbras)" autocomplete="off" />
          <div class="mc-fight-vs">VS</div>
          <input type="text" id="minibia-copilot-fight-b" list="minibia-copilot-fight-datalist" placeholder="Monster B (e.g. Vesperoth)" autocomplete="off" />
        </div>
        <datalist id="minibia-copilot-fight-datalist"></datalist>
        <div class="mc-fight-actions">
          <button type="button" id="minibia-copilot-fight-go">⚔ Fight!</button>
          <button type="button" id="minibia-copilot-fight-refresh-lib">Reload Library</button>
        </div>
        <div class="mc-fight-status" id="minibia-copilot-fight-status">Loading library…</div>
        <div class="mc-fight-result" id="minibia-copilot-fight-result" hidden></div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeFightModal();
    });
    modal.querySelector("#minibia-copilot-fight-close")?.addEventListener("click", closeFightModal);
    modal.querySelector("#minibia-copilot-fight-go")?.addEventListener("click", runFightSimulation);
    modal.querySelector("#minibia-copilot-fight-refresh-lib")?.addEventListener("click", () => {
      bot.fightEstimator?.clearCache?.();
      loadFightLibrary(true);
    });
    [modal.querySelector("#minibia-copilot-fight-a"), modal.querySelector("#minibia-copilot-fight-b")].forEach((input) => {
      if (!input) return;
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          runFightSimulation();
        }
      });
    });

    bot.addCleanup(() => modal?.remove());
    return modal;
  }

  function openFightModal() {
    const modal = ensureFightModal();
    modal.dataset.open = "true";
    loadFightLibrary(false);
  }

  function closeFightModal() {
    const modal = document.getElementById("minibia-copilot-fight-modal");
    if (modal) modal.dataset.open = "false";
  }

  function fillFightDatalist() {
    const datalist = document.getElementById("minibia-copilot-fight-datalist");
    if (!datalist) return;
    const status = bot.fightEstimator?.status?.();
    const count = status?.monsterCount || 0;
    if (!count) {
      datalist.innerHTML = "";
      return;
    }
    const monsters = bot.fightEstimator?.searchMonsters?.("", 9999)
      || (window.minibiaCopilot?.fightEstimator?.searchMonsters?.("", 9999));
    if (monsters && monsters.length) {
      datalist.innerHTML = monsters.map((m) => `<option value="${escapeHtml(m.name)}"></option>`).join("");
      return;
    }
    const a = document.getElementById("minibia-copilot-fight-a");
    if (a) a.placeholder = "Library not indexed; type a known name";
  }

  async function loadFightLibrary(force) {
    const statusEl = document.getElementById("minibia-copilot-fight-status");
    if (statusEl) statusEl.textContent = force ? "Reloading library…" : "Loading library…";
    try {
      await bot.fightEstimator?.fetchLibrary?.({ force });
      const status = bot.fightEstimator?.status?.();
      const count = status?.monsterCount || 0;
      if (statusEl) statusEl.textContent = `Library: ${count} monsters loaded.`;
      fillFightDatalist();
    } catch (error) {
      if (statusEl) statusEl.textContent = "Library load failed: " + (error?.message || String(error));
    }
  }

  async function runFightSimulation() {
    const a = document.getElementById("minibia-copilot-fight-a")?.value?.trim();
    const b = document.getElementById("minibia-copilot-fight-b")?.value?.trim();
    const resultEl = document.getElementById("minibia-copilot-fight-result");
    if (!resultEl) return;
    if (!a || !b) {
      resultEl.hidden = false;
      resultEl.innerHTML = '<div class="mc-fight-verdict">Pick two monsters first.</div>';
      return;
    }

    resultEl.hidden = false;
    resultEl.innerHTML = '<div class="mc-fight-verdict">Simulating…</div><div class="mc-fight-status">Checking Minibia library and Tibia wiki for missing monsters…</div>';

    let outcome;
    try {
      outcome = await bot.fightEstimator?.simulateAsync?.(a, b);
    } catch (error) {
      resultEl.innerHTML = `<div class="mc-fight-verdict">⚠ ${escapeHtml(error?.message || String(error))}</div>`;
      return;
    }
    if (!outcome) {
      resultEl.innerHTML = '<div class="mc-fight-verdict">Estimator not available.</div>';
      return;
    }
    if (outcome.error) {
      resultEl.innerHTML = `<div class="mc-fight-verdict">⚠ ${escapeHtml(outcome.error)}</div>`;
      return;
    }

    const verdict = outcome.winner === "a"
      ? `🏆 ${escapeHtml(outcome.winnerName)} wins — confidence: ${escapeHtml(outcome.confidence)}`
      : outcome.winner === "b"
      ? `🏆 ${escapeHtml(outcome.winnerName)} wins — confidence: ${escapeHtml(outcome.confidence)}`
      : "🤝 Draw";
    const winnerKey = outcome.winner;

    function renderCard(side, snap) {
      const isWinner = winnerKey === side;
      const isLoser = winnerKey !== "draw" && winnerKey !== side;
      const ttkText = snap.ttkOpponentSec != null ? `${snap.ttkOpponentSec}s` : "n/a";
      const sourceBadge = snap.source === "wiki"
        ? '<span style="font-size:9px;color:#9fb3c8;margin-left:6px;">[wiki]</span>'
        : '<span style="font-size:9px;color:#8c7a52;margin-left:6px;">[library]</span>';
      return `
        <div class="mc-fight-card" ${isWinner ? 'data-winner="true"' : ""} ${isLoser ? 'data-loser="true"' : ""}>
          <h4>${escapeHtml(snap.name)}${sourceBadge}</h4>
          <dl>
            <dt>HP</dt><dd>${escapeHtml(snap.health)}</dd>
            <dt>Armor</dt><dd>${escapeHtml(snap.armor)}</dd>
            <dt>Speed</dt><dd>${escapeHtml(snap.speed)}</dd>
            <dt>Attacks</dt><dd>${escapeHtml(snap.attackCount)}</dd>
            <dt>Est. DPS</dt><dd>${escapeHtml(snap.dps)}</dd>
            <dt>Kills in</dt><dd>${escapeHtml(ttkText)}</dd>
            <dt>Immune</dt><dd>${escapeHtml(snap.immunities.join(", ") || "—")}</dd>
            <dt>Exp</dt><dd>${escapeHtml(snap.experience)}</dd>
          </dl>
        </div>
      `;
    }

    const reasonsHtml = (outcome.reasons || []).map((r) => `<li>${escapeHtml(r)}</li>`).join("");

    resultEl.hidden = false;
    resultEl.innerHTML = `
      <div class="mc-fight-verdict">${verdict}</div>
      ${outcome.hpRemaining ? `<div class="mc-fight-status">Winner ends with ~${outcome.hpRemaining} HP remaining.</div>` : ""}
      <div class="mc-fight-grid">
        ${renderCard("a", outcome.a)}
        ${renderCard("b", outcome.b)}
      </div>
      ${reasonsHtml ? `<ul class="mc-fight-reasons">${reasonsHtml}</ul>` : ""}
    `;
  }

  function refreshLootbagStatus() {
    const status = bot.lootbag?.status?.();
    if (!status) return;

    const enabledInput = document.getElementById("minibia-copilot-lootbag-enabled");
    const list = document.getElementById("minibia-copilot-lootbag-list");
    const statusLabel = document.getElementById("minibia-copilot-lootbag-status");

    if (enabledInput && document.activeElement !== enabledInput) {
      enabledInput.checked = !!status.running;
    }

    if (statusLabel) {
      const itemCount = status.itemCount || 0;
      if (!status.running) {
        statusLabel.textContent = `Status: idle (${itemCount} item${itemCount === 1 ? "" : "s"} configured)`;
      } else if (!itemCount) {
        statusLabel.textContent = "Status: running but no items configured";
      } else if (status.droppedSinceStart) {
        const last = status.lastDroppedName ? ` — last: ${status.lastDroppedName}` : "";
        statusLabel.textContent = `Status: dropped ${status.droppedSinceStart} this session${last}`;
      } else {
        statusLabel.textContent = `Status: watching (${itemCount} item${itemCount === 1 ? "" : "s"})`;
      }
    }

    if (list) {
      const items = bot.lootbag?.getItems?.() || [];
      if (!items.length) {
        list.innerHTML = '<div class="mc-small-note">No items configured. Add an item name above (e.g. "small stone").</div>';
      } else {
        list.innerHTML = items.map((name) => (
          `<div class="mc-loot-row" data-name="${escapeHtml(name)}">` +
            `<span>${escapeHtml(name)}</span>` +
            `<button type="button" class="mc-small-button" data-lootbag-remove="${escapeHtml(name)}" title="Remove">✕</button>` +
          `</div>`
        )).join("");
      }
    }
  }

  function refreshAttackPriorityUI() {
    const list = document.getElementById("minibia-copilot-attack-priority-list");
    if (!list) return;

    const names = bot.attack?.getPriorityTargets?.() || [];
    if (!names.length) {
      list.innerHTML = '<div class="mc-small-note">No priority targets yet. Add a monster name above.</div>';
    } else {
      list.innerHTML = names.map((name, index) => (
        `<div class="mc-priority-row" data-name="${escapeHtml(name)}">` +
          `<span class="mc-priority-rank">${index + 1}.</span>` +
          `<span class="mc-priority-name">${escapeHtml(name)}</span>` +
          `<button type="button" class="mc-small-button" data-attack-priority-up="${escapeHtml(name)}" title="Move up">↑</button>` +
          `<button type="button" class="mc-small-button" data-attack-priority-down="${escapeHtml(name)}" title="Move down">↓</button>` +
          `<button type="button" class="mc-small-button" data-attack-priority-remove="${escapeHtml(name)}" title="Remove">✕</button>` +
        `</div>`
      )).join("");
    }
  }

  function refreshAlphaWatchStatus() {
    const status = bot.alphaWatch?.status?.();
    if (!status) return;

    const enabledInput = document.getElementById("minibia-copilot-alpha-watch-enabled");
    const statusLabel = document.getElementById("minibia-copilot-alpha-watch-status");

    if (enabledInput && document.activeElement !== enabledInput) {
      enabledInput.checked = !!status.running;
    }

    if (statusLabel) {
      if (!status.running) {
        statusLabel.textContent = "Status: idle";
      } else {
        const count = status.visibleAlphas?.length || 0;
        if (count === 0) {
          statusLabel.textContent = "Status: watching — none on screen";
        } else if (count === 1) {
          const a = status.visibleAlphas[0];
          statusLabel.textContent = `Status: 1 nearby — ${a.name}`;
        } else {
          statusLabel.textContent = `Status: ${count} alphas nearby`;
        }
      }
    }
  }

function refreshAntiBotStatus() {
  const status = bot.antiBot?.status?.();

  const enabledInput = document.getElementById(
    "minibia-copilot-antibot-enabled"
  );

  const statusLabel = document.getElementById(
    "minibia-copilot-antibot-status"
  );

  const hooksLabel = document.getElementById(
    "minibia-copilot-antibot-hooks"
  );

  if (!status) {
    if (enabledInput) enabledInput.checked = false;
    if (statusLabel) statusLabel.textContent =
      "Estado: módulo no instalado";

    if (hooksLabel) hooksLabel.textContent =
      "Detección: no disponible";

    return;
  }

  if (enabledInput && document.activeElement !== enabledInput) {
    enabledInput.checked = !!status.running;
  }

  if (statusLabel) {
    statusLabel.textContent = status.running
      ? "Estado: AntiBot activo"
      : "Estado: AntiBot detenido";
  }

  if (hooksLabel) {
    const hooks = status.hooks || {};

    hooksLabel.textContent =
      `Packet: ${hooks.packet ? "OK" : "Pendiente"} | ` +
      `Cancel: ${hooks.cancelMessage ? "OK" : "Pendiente"} | ` +
      `Chat: ${hooks.channelPoll ? "OK" : "Inactivo"}`;
  }
}



  function refreshMagicWallStatus() {
    const enabledInput = document.getElementById("minibia-copilot-magic-wall-enabled");
    const audioInput = document.getElementById("minibia-copilot-magic-wall-audio");
    const durationInput = document.getElementById("minibia-copilot-magic-wall-duration");
    const leadInput = document.getElementById("minibia-copilot-magic-wall-lead");
    const statusLabel = document.getElementById("minibia-copilot-magic-wall-status");
    const status = bot.magicWall?.status?.();

    if (enabledInput) {
      enabledInput.checked = !!status?.running;
    }
    if (audioInput) {
      audioInput.checked = !!status?.config?.audioOnExpiry;
    }
    if (durationInput && document.activeElement !== durationInput) {
      const primary = status?.config?.patternSpecs?.find((spec) =>
        String(spec?.name || "").toLowerCase().includes("magic wall")
      );
      const seconds = primary ? Math.round((Number(primary.durationMs) || 20000) / 1000) : 20;
      durationInput.value = String(seconds);
    }
    if (leadInput && document.activeElement !== leadInput) {
      const lead = Math.round((Number(status?.config?.flashLeadMs) || 3000) / 1000);
      leadInput.value = String(lead);
    }
    if (statusLabel) {
      const activeCount = Array.isArray(status?.timers) ? status.timers.length : 0;
      if (!status?.running) {
        statusLabel.textContent = "Status: idle";
      } else if (activeCount === 0) {
        statusLabel.textContent = "Status: watching";
      } else {
        statusLabel.textContent = `Status: ${activeCount} active`;
      }
    }
  }

  function refreshTalkStatus() {
    const talkToggle = document.getElementById("minibia-copilot-talk-enabled");
    const statusLabel = document.getElementById("minibia-copilot-talk-status");
    const status = bot.talk?.status?.();

    if (talkToggle) {
      talkToggle.checked = !!status?.running;
    }

    if (statusLabel) {
      if (!status?.config?.apiKey) {
        statusLabel.textContent = "Status: API key missing";
      } else if (status?.pending) {
        statusLabel.textContent = "Status: generating";
      } else if (status?.running) {
        statusLabel.textContent = "Status: listening to Default";
      } else {
        statusLabel.textContent = "Status: idle";
      }
    }
  }

  function refreshVisibleCreatures() {
    const list = document.getElementById("minibia-copilot-visible-creatures-list");
    if (!list) return;

    const status = bot.xray?.status?.();
    const me = status?.playerPosition || null;
    const creatures = status?.visibleCreatures || [];
    const selectedFloor = status?.config?.selectedFloor;
    list.innerHTML = "";

    if (!me) {
      const note = document.createElement("div");
      note.className = "mc-small-note";
      note.textContent = "Modo Battle List (solo visibles): nombres y HP. No detecta criaturas ocultas ni otros pisos; faltan coordenadas.";
      list.appendChild(note);

      const entries = status?.battleListCreatures || [];
      if (!status?.battleListWindowVisible) {
        const hint = document.createElement("div");
        hint.className = "mc-small-note";
        hint.textContent = entries.length
          ? (status?.battleListUpdatesWhileHiddenConfirmed
            ? "Battle cerrada · cambios en las filas detectados tras el cierre."
            : "Battle cerrada · filas presentes; aún no se confirma que sigan actualizándose.")
          : "Battle cerrada · no hay filas de criaturas disponibles en el HTML.";
        list.appendChild(hint);
      }
      if (entries.length === 0) {
        const hint = document.createElement("div");
        hint.className = "mc-small-note";
        hint.textContent = "Battle List no contiene criaturas en este momento.";
        list.appendChild(hint);
      } else {
        entries.forEach((entry) => {
          const row = document.createElement("div");
          row.className = "mc-creature-row";
          const name = document.createElement("div");
          name.className = "mc-creature-name";
          name.textContent = entry.name;
          row.appendChild(name);
          const meta = document.createElement("div");
          meta.className = "mc-small-note";
          const info = [
            entry.detail,
            entry.healthText ? `${entry.healthText} HP` : "HP no disponible",
            `ID ${entry.id}`,
          ].filter(Boolean);
          meta.textContent = info.join(" · ");
          row.appendChild(meta);
          list.appendChild(row);
        });
      }
      return;
    }

    const getFloorOffset = (creature) => (creature.position?.z || 0) - me.z;
    const getFloorDistance = (creature) => Math.abs(getFloorOffset(creature));

    const visibleCreatures = creatures
      .filter((creature) => {
        const floor = creature?.position?.z;
        if (floor == null) {
          return false;
        }

        if (selectedFloor != null) {
          return floor === selectedFloor;
        }

        return floor !== me.z;
      })
      .sort((a, b) => {
      const floorDistanceDiff = getFloorDistance(a) - getFloorDistance(b);
      if (floorDistanceDiff !== 0) return floorDistanceDiff;

      const floorOffsetDiff = getFloorOffset(a) - getFloorOffset(b);
      if (floorOffsetDiff !== 0) return floorOffsetDiff;

      const aDist = Math.abs((a.position?.x || 0) - me.x) + Math.abs((a.position?.y || 0) - me.y);
      const bDist = Math.abs((b.position?.x || 0) - me.x) + Math.abs((b.position?.y || 0) - me.y);
      return aDist - bDist;
    });

    if (!visibleCreatures.length) {
      const empty = document.createElement("div");
      empty.className = "mc-small-note";
      empty.textContent = selectedFloor == null
        ? "No off-floor creatures."
        : `No creatures on floor ${selectedFloor}.`;
      list.appendChild(empty);
      return;
    }

    let currentFloor = null;

    visibleCreatures.forEach((creature) => {
      const floor = creature.position?.z;
      if (floor !== currentFloor) {
        currentFloor = floor;
        const floorOffset = me.z - floor;
        const floorOffsetLabel =
          floorOffset === 0 ? "0" : floorOffset > 0 ? `+${floorOffset}` : `${floorOffset}`;

        const floorLabel = document.createElement("div");
        floorLabel.className = "mc-floor-label";
        floorLabel.textContent = floorOffsetLabel;
        list.appendChild(floorLabel);
      }

      const row = document.createElement("div");
      row.className = "mc-creature-row";

      const name = document.createElement("div");
      name.className = "mc-creature-name";
      name.textContent = creature.name || (creature.type === 0 ? "Player" : "Mob");

      const meta = document.createElement("div");
      meta.className = "mc-small-note";
      meta.textContent = `${creature.type === 0 ? "Player" : "Mob"} at ${creature.position.x}, ${creature.position.y}, ${creature.position.z}`;

      row.appendChild(name);
      row.appendChild(meta);
      list.appendChild(row);
    });
  }

  function setPanelCollapsed(panel, collapsed) {
    if (!panel) return;

    const body = panel.querySelector(".mc-body");
    const toggle = panel.querySelector("#minibia-copilot-collapse");
    const nextCollapsed = !!collapsed;

    panel.dataset.collapsed = nextCollapsed ? "true" : "false";

    if (body) {
      body.hidden = nextCollapsed;
    }

    if (toggle) {
      toggle.textContent = nextCollapsed ? "+" : "−";
      toggle.setAttribute("aria-label", nextCollapsed ? "Maximize panel" : "Minimize panel");
      toggle.setAttribute("title", nextCollapsed ? "Maximize" : "Minimize");
    }

    savePanelCollapsed(nextCollapsed);
  }

  function applySavedPanelPosition(panel, key = panelPositionKey) {
    const position = getSavedPanelPosition(key);
    if (!position) return;

    if (typeof position.top === "number") {
      panel.style.top = `${position.top}px`;
    }

    if (typeof position.left === "number") {
      panel.style.left = `${position.left}px`;
      panel.style.right = "auto";
    }
  }

  function clampPanelPosition(panel, left, top) {
    const maxLeft = Math.max(0, window.innerWidth - panel.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - panel.offsetHeight);

    return {
      left: Math.min(Math.max(0, left), maxLeft),
      top: Math.min(Math.max(0, top), maxTop),
    };
  }

  function enableDrag(panel, key = panelPositionKey) {
    const handle = panel.querySelector(".mc-title");
    if (!handle) return;

    let dragState = null;

    const onMouseMove = (event) => {
      if (!dragState) return;

      const next = clampPanelPosition(
        panel,
        event.clientX - dragState.offsetX,
        event.clientY - dragState.offsetY
      );

      panel.style.left = `${next.left}px`;
      panel.style.top = `${next.top}px`;
      panel.style.right = "auto";
    };

    const onMouseUp = () => {
      if (!dragState) return;

      dragState = null;
      const rect = panel.getBoundingClientRect();
      savePanelPosition({ left: rect.left, top: rect.top }, key);
    };

    handle.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;

      const rect = panel.getBoundingClientRect();
      dragState = {
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
      };

      event.preventDefault();
    });

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    bot.addCleanup(() => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    });
  }

  function inject() {
    destroy();

    const style = document.createElement("style");
    style.id = "minibia-copilot-style";
    style.textContent = `
      #minibia-copilot-panel {
        position: fixed;
        z-index: 999999;
        top: 16px;
        right: 16px;
        width: 460px;
        max-width: calc(100vw - 32px);
        max-height: calc(100vh - 32px);
        display: flex;
        flex-direction: column;
        padding: 0;
        border: 1px solid rgba(224, 200, 148, 0.45);
        border-radius: 12px;
        background: linear-gradient(180deg, rgba(30, 23, 15, 0.97), rgba(15, 11, 8, 0.98));
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
        color: #f1e2b8;
        font: 12px/1.4 Verdana, sans-serif;
        user-select: none;
        overflow: hidden;
      }

      #minibia-copilot-panel[data-collapsed="true"] {
        width: 200px;
        max-height: none;
      }

      #minibia-copilot-panel .mc-title {
        margin: 0;
        font-weight: 700;
        font-size: 12px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        cursor: move;
        color: #f7eccf;
      }

      #minibia-copilot-panel .mc-title-accent {
        color: #ffcf5a;
      }

      #minibia-copilot-panel .mc-titlebar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 10px 12px;
        border-bottom: 1px solid rgba(224, 200, 148, 0.22);
        background: linear-gradient(180deg, rgba(60, 46, 28, 0.55), rgba(28, 20, 12, 0.25));
      }

      #minibia-copilot-panel .mc-titlebar-actions {
        display: flex;
        gap: 4px;
      }

      #minibia-copilot-panel .mc-icon-button {
        width: 24px;
        min-width: 24px;
        height: 24px;
        padding: 0;
        border-radius: 6px;
        font-weight: 700;
        font-size: 14px;
        line-height: 1;
      }

      #minibia-copilot-panel #minibia-copilot-pause-toggle[data-paused="true"] {
        color: #ffcf5a;
        border-color: rgba(255, 207, 90, 0.6);
        background: linear-gradient(180deg, rgba(120, 80, 20, 0.7), rgba(60, 40, 10, 0.7));
        box-shadow: 0 0 8px rgba(255, 207, 90, 0.4) inset;
      }

      #minibia-copilot-panel[data-collapsed="true"] .mc-tabs,
      #minibia-copilot-panel[data-collapsed="true"] .mc-hero,
      #minibia-copilot-panel[data-collapsed="true"] .mc-body {
        display: none !important;
      }

      #minibia-copilot-panel .mc-hero {
        position: relative;
        height: 96px;
        padding: 0;
        border-bottom: 1px solid rgba(224, 200, 148, 0.22);
        background:
          radial-gradient(ellipse at center, rgba(40, 28, 12, 0) 0%, rgba(15, 11, 8, 0.55) 100%),
          rgba(0, 0, 0, 0.25);
        overflow: hidden;
      }

      #minibia-copilot-panel .mc-hero img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        object-position: center;
        display: block;
        image-rendering: pixelated;
        image-rendering: crisp-edges;
      }

      #minibia-copilot-panel .mc-hero[hidden] {
        display: none !important;
      }

      #minibia-copilot-panel .mc-tabs {
        display: flex;
        padding: 6px 6px 0;
        gap: 1px;
        border-bottom: 1px solid rgba(224, 200, 148, 0.22);
        background: rgba(0, 0, 0, 0.12);
        overflow-x: auto;
        scrollbar-width: thin;
      }

      #minibia-copilot-panel .mc-tabs::-webkit-scrollbar {
        height: 4px;
      }
      #minibia-copilot-panel .mc-tabs::-webkit-scrollbar-thumb {
        background: rgba(224, 200, 148, 0.18);
        border-radius: 4px;
      }

      #minibia-copilot-panel .mc-tab-button {
        flex: 1 1 0;
        min-width: 0;
        width: auto;
        padding: 6px 2px 8px;
        border: 0;
        border-bottom: 2px solid transparent;
        border-radius: 6px 6px 0 0;
        background: transparent;
        color: #8c7a52;
        font-size: 9px;
        font-weight: 600;
        letter-spacing: 0.02em;
        text-transform: uppercase;
        line-height: 1.15;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        white-space: nowrap;
      }

      #minibia-copilot-panel .mc-tab-button:hover {
        color: #f1e2b8;
        background: rgba(224, 200, 148, 0.08);
      }

      #minibia-copilot-panel .mc-tab-button[data-active="true"] {
        color: #ffcf5a;
        border-bottom-color: #ffcf5a;
        background: rgba(255, 207, 90, 0.06);
      }

      #minibia-copilot-panel .mc-tab-icon {
        font-size: 14px;
        line-height: 1;
      }

      #minibia-copilot-panel .mc-body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 10px 12px 14px;
      }

      #minibia-copilot-panel .mc-body::-webkit-scrollbar {
        width: 6px;
      }

      #minibia-copilot-panel .mc-body::-webkit-scrollbar-thumb {
        background: rgba(224, 200, 148, 0.18);
        border-radius: 6px;
      }

      #minibia-copilot-panel .mc-tab-pane[hidden] {
        display: none !important;
      }

      #minibia-copilot-panel .mc-tab-pane {
        display: grid;
        gap: 10px;
      }

      #minibia-copilot-panel .mc-section {
        padding: 10px 11px;
        border: 1px solid rgba(224, 200, 148, 0.18);
        border-radius: 8px;
        background: linear-gradient(180deg, rgba(50, 38, 22, 0.45), rgba(28, 20, 12, 0.55));
      }

      #minibia-copilot-panel .mc-column-section:first-child {
        padding-top: 10px;
      }

      #minibia-copilot-panel .mc-label {
        margin: 0 0 8px;
        color: #ffcf5a;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        word-break: break-word;
      }

      #minibia-copilot-panel .mc-snapshot {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        padding: 10px;
        border: 1px solid rgba(224, 200, 148, 0.22);
        border-radius: 8px;
        background: linear-gradient(180deg, rgba(40, 30, 18, 0.6), rgba(20, 14, 8, 0.7));
      }

      #minibia-copilot-panel .mc-stat {
        text-align: center;
      }

      #minibia-copilot-panel .mc-stat-label {
        display: block;
        font-size: 9px;
        color: #8c7a52;
        text-transform: uppercase;
        letter-spacing: 0.08em;
      }

      #minibia-copilot-panel .mc-stat-value {
        display: block;
        margin-top: 2px;
        font-size: 14px;
        font-weight: 700;
        color: #f7eccf;
      }

      #minibia-copilot-panel .mc-stat-value[data-tone="hp"] {
        color: #ff7d6f;
      }

      #minibia-copilot-panel .mc-stat-value[data-tone="mana"] {
        color: #6fa8ff;
      }

      #minibia-copilot-panel .mc-stat-value[data-tone="lvl"] {
        color: #ffcf5a;
      }

      #minibia-copilot-panel .mc-hunt-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
      }

      #minibia-copilot-panel .mc-hunt-grid[hidden] {
        display: none !important;
      }

      #minibia-copilot-panel .mc-hunt-cell {
        display: flex;
        flex-direction: column;
        gap: 1px;
        padding: 6px 8px;
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid rgba(224, 200, 148, 0.12);
      }

      #minibia-copilot-panel .mc-hunt-cell > span:last-child {
        color: #f7eccf;
        font-weight: 700;
        font-size: 12px;
      }

      #minibia-copilot-panel .mc-tracked-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 5px 8px;
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid rgba(224, 200, 148, 0.1);
      }

      #minibia-copilot-panel .mc-tracked-name {
        display: flex;
        align-items: center;
        gap: 6px;
        color: #f7eccf;
      }

      #minibia-copilot-panel .mc-tracked-dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #6b6b6b;
      }

      #minibia-copilot-panel .mc-tracked-dot[data-online="true"] {
        background: #65d96b;
        box-shadow: 0 0 6px rgba(120, 220, 130, 0.6);
      }

      #minibia-copilot-panel .mc-death-row {
        padding: 6px 8px;
        border-radius: 6px;
        background: rgba(120, 30, 30, 0.18);
        border: 1px solid rgba(255, 100, 100, 0.18);
      }

      #minibia-copilot-panel .mc-death-row-empty {
        padding: 8px;
        color: #8c7a52;
        text-align: center;
        font-style: italic;
      }

      #minibia-copilot-panel .mc-death-row .mc-death-head {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-weight: 700;
        color: #ffb0a8;
      }

      #minibia-copilot-panel .mc-death-row .mc-death-body {
        margin-top: 2px;
        color: #d3c49d;
        font-size: 11px;
        line-height: 1.3;
      }

      #minibia-copilot-panel .mc-subtabs {
        display: flex;
        gap: 4px;
        margin-bottom: -4px;
      }

      #minibia-copilot-panel .mc-subtab-button {
        flex: 1;
        width: auto;
        padding: 6px 8px;
        border: 1px solid rgba(224, 200, 148, 0.2);
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.25);
        color: #8c7a52;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        cursor: pointer;
      }

      #minibia-copilot-panel .mc-subtab-button:hover {
        color: #f1e2b8;
      }

      #minibia-copilot-panel .mc-subtab-button[data-active="true"] {
        color: #ffcf5a;
        border-color: rgba(255, 207, 90, 0.45);
        background: rgba(255, 207, 90, 0.1);
      }

      #minibia-copilot-panel .mc-tracked-name-text {
        display: flex;
        flex-direction: column;
        line-height: 1.1;
      }

      #minibia-copilot-panel .mc-tracked-meta {
        color: #8c7a52;
        font-size: 10px;
        letter-spacing: 0.02em;
        margin-top: 2px;
      }

      #minibia-copilot-panel .mc-tracked-actions {
        display: flex;
        gap: 4px;
      }

      #minibia-copilot-panel .mc-tracked-actions .mc-small-button {
        padding: 3px 7px;
        font-size: 11px;
      }

      #minibia-copilot-panel .mc-priority-block {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        border: 1px solid rgba(224, 200, 148, 0.18);
        border-radius: 8px;
        background: rgba(0, 0, 0, 0.18);
      }

      #minibia-copilot-panel .mc-priority-block[hidden] {
        display: none !important;
      }

      #minibia-copilot-panel #minibia-copilot-attack-priority-list {
        max-height: 200px;
        overflow-y: auto;
        padding-right: 4px;
        scrollbar-width: thin;
      }

      #minibia-copilot-panel .mc-priority-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 5px 8px;
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid rgba(224, 200, 148, 0.1);
      }

      #minibia-copilot-panel .mc-priority-row .mc-priority-rank {
        color: #ffcf5a;
        font-weight: 700;
        min-width: 22px;
      }

      #minibia-copilot-panel .mc-priority-row .mc-priority-name {
        flex: 1;
        color: #f7eccf;
        word-break: break-word;
      }

      #minibia-copilot-panel .mc-priority-row .mc-small-button {
        padding: 3px 6px;
        font-size: 11px;
      }

      #minibia-copilot-panel #minibia-copilot-lootbag-list {
        max-height: 200px;
        overflow-y: auto;
        padding-right: 4px;
        scrollbar-width: thin;
      }

      #minibia-copilot-panel .mc-loot-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 5px 8px;
        border-radius: 6px;
        background: rgba(50, 30, 8, 0.35);
        border: 1px solid rgba(224, 200, 148, 0.1);
        color: #f7eccf;
      }

      #minibia-copilot-panel .mc-loot-row .mc-small-button {
        padding: 3px 7px;
        font-size: 11px;
      }

      #minibia-copilot-tracker-toasts {
        position: fixed;
        z-index: 2147483645;
        pointer-events: none;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        font: 13px/1.35 Verdana, sans-serif;
      }

      #minibia-copilot-tracker-toasts .mc-toast {
        pointer-events: auto;
        max-width: 480px;
        padding: 8px 14px;
        border-radius: 8px;
        border: 1px solid currentColor;
        background: rgba(12, 10, 6, 0.92);
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);
        color: #f7eccf;
        animation: mc-toast-in 220ms ease-out;
      }

      #minibia-copilot-tracker-toasts .mc-toast[data-tone="login"] {
        color: #65d96b;
        background: linear-gradient(180deg, rgba(20, 50, 22, 0.95), rgba(12, 10, 6, 0.95));
      }

      #minibia-copilot-tracker-toasts .mc-toast[data-tone="death"] {
        color: #ff7d6f;
        background: linear-gradient(180deg, rgba(70, 16, 16, 0.95), rgba(12, 10, 6, 0.95));
      }

      #minibia-copilot-tracker-toasts .mc-toast[data-tone="alpha"] {
        color: #ffcf5a;
        background: linear-gradient(180deg, rgba(70, 50, 12, 0.95), rgba(12, 10, 6, 0.95));
      }

      #minibia-copilot-tracker-toasts .mc-toast .mc-toast-name {
        font-weight: 700;
      }

      #minibia-copilot-tracker-toasts .mc-toast .mc-toast-body {
        color: #d3c49d;
        font-size: 12px;
      }

      #minibia-copilot-tracker-toasts .mc-toast-leaving {
        animation: mc-toast-out 240ms ease-in forwards;
      }

      @keyframes mc-toast-in {
        from { opacity: 0; transform: translateY(-8px); }
        to { opacity: 1; transform: translateY(0); }
      }
      @keyframes mc-toast-out {
        to { opacity: 0; transform: translateY(-8px); }
      }

      #minibia-copilot-fight-modal {
        position: fixed;
        inset: 0;
        z-index: 2147483640;
        display: none;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.55);
        font: 12px/1.4 Verdana, sans-serif;
        color: #f1e2b8;
      }

      #minibia-copilot-fight-modal[data-open="true"] {
        display: flex;
      }

      #minibia-copilot-fight-modal .mc-fight-dialog {
        width: min(640px, calc(100vw - 32px));
        max-height: calc(100vh - 64px);
        overflow-y: auto;
        padding: 16px;
        border: 1px solid rgba(224, 200, 148, 0.45);
        border-radius: 12px;
        background: linear-gradient(180deg, rgba(30, 23, 15, 0.98), rgba(15, 11, 8, 0.99));
        box-shadow: 0 16px 36px rgba(0, 0, 0, 0.55);
      }

      #minibia-copilot-fight-modal .mc-fight-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        margin-bottom: 12px;
        padding-bottom: 8px;
        border-bottom: 1px solid rgba(224, 200, 148, 0.25);
      }

      #minibia-copilot-fight-modal .mc-fight-title {
        margin: 0;
        font-size: 13px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #ffcf5a;
      }

      #minibia-copilot-fight-modal .mc-fight-pickers {
        display: grid;
        grid-template-columns: 1fr auto 1fr;
        gap: 8px;
        align-items: center;
      }

      #minibia-copilot-fight-modal .mc-fight-vs {
        font-weight: 700;
        font-size: 16px;
        color: #ffcf5a;
        text-align: center;
      }

      #minibia-copilot-fight-modal input {
        width: 100%;
        box-sizing: border-box;
        padding: 8px 10px;
        border: 1px solid rgba(224, 200, 148, 0.4);
        border-radius: 8px;
        background: rgba(16, 12, 8, 0.92);
        color: #f7eccf;
        font: inherit;
      }

      #minibia-copilot-fight-modal button {
        padding: 8px 14px;
        border: 1px solid rgba(224, 200, 148, 0.4);
        border-radius: 8px;
        background: linear-gradient(180deg, #635133, #3f321f);
        color: #f7eccf;
        cursor: pointer;
        font: inherit;
        font-weight: 700;
      }

      #minibia-copilot-fight-modal .mc-fight-actions {
        display: flex;
        gap: 8px;
        margin-top: 12px;
      }

      #minibia-copilot-fight-modal .mc-fight-result {
        margin-top: 14px;
        padding: 12px;
        border: 1px solid rgba(224, 200, 148, 0.22);
        border-radius: 8px;
        background: rgba(0, 0, 0, 0.3);
      }

      #minibia-copilot-fight-modal .mc-fight-verdict {
        font-size: 14px;
        font-weight: 700;
        color: #ffcf5a;
        margin-bottom: 8px;
      }

      #minibia-copilot-fight-modal .mc-fight-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
        margin-top: 8px;
      }

      #minibia-copilot-fight-modal .mc-fight-card {
        padding: 8px 10px;
        border: 1px solid rgba(224, 200, 148, 0.18);
        border-radius: 8px;
        background: rgba(40, 28, 14, 0.4);
      }

      #minibia-copilot-fight-modal .mc-fight-card[data-winner="true"] {
        border-color: rgba(120, 220, 130, 0.6);
        background: linear-gradient(180deg, rgba(30, 80, 32, 0.4), rgba(20, 14, 8, 0.6));
      }

      #minibia-copilot-fight-modal .mc-fight-card[data-loser="true"] {
        border-color: rgba(255, 100, 100, 0.4);
        background: linear-gradient(180deg, rgba(80, 20, 20, 0.4), rgba(20, 14, 8, 0.6));
      }

      #minibia-copilot-fight-modal .mc-fight-card h4 {
        margin: 0 0 6px;
        color: #f7eccf;
      }

      #minibia-copilot-fight-modal .mc-fight-card dl {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 2px 8px;
        margin: 0;
        font-size: 11px;
      }

      #minibia-copilot-fight-modal .mc-fight-card dt {
        color: #8c7a52;
      }

      #minibia-copilot-fight-modal .mc-fight-card dd {
        margin: 0;
        color: #f1e2b8;
      }

      #minibia-copilot-fight-modal ul.mc-fight-reasons {
        margin: 10px 0 0;
        padding-left: 18px;
        color: #d3c49d;
        font-size: 11px;
        line-height: 1.4;
      }

      #minibia-copilot-fight-modal .mc-fight-status {
        margin-top: 8px;
        color: #8c7a52;
        font-size: 11px;
      }

      #minibia-copilot-panel .mc-actions {
        display: grid;
        gap: 6px;
      }

      #minibia-copilot-panel .mc-actions-inline-three {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }

      #minibia-copilot-panel .mc-actions-inline-two {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      #minibia-copilot-panel button {
        width: 100%;
        padding: 8px 10px;
        border: 1px solid rgba(224, 200, 148, 0.35);
        border-radius: 8px;
        background: linear-gradient(180deg, #635133, #3f321f);
        color: #f7eccf;
        font: inherit;
        cursor: pointer;
      }

      #minibia-copilot-panel button:hover {
        background: linear-gradient(180deg, #755f3d, #4f4028);
      }

      #minibia-copilot-panel input,
      #minibia-copilot-panel textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 8px 10px;
        border: 1px solid rgba(224, 200, 148, 0.35);
        border-radius: 8px;
        background: rgba(16, 12, 8, 0.88);
        color: #f7eccf;
        font: inherit;
      }

      #minibia-copilot-panel textarea {
        min-height: 72px;
        resize: vertical;
      }

      #minibia-copilot-panel .mc-toggle {
        display: flex;
        align-items: center;
        gap: 8px;
        color: #d3c49d;
      }

      #minibia-copilot-panel .mc-toggle input[type="checkbox"] {
        width: auto;
        margin: 0;
      }

      #minibia-copilot-panel .mc-row {
        display: grid;
        grid-template-columns: auto 1fr;
        align-items: center;
        gap: 8px;
      }

      #minibia-copilot-panel .mc-row-compact {
        grid-template-columns: auto auto;
        justify-content: start;
      }

      #minibia-copilot-panel .mc-row .mc-toggle {
        white-space: nowrap;
      }

      #minibia-copilot-panel .mc-row input[type="text"] {
        min-width: 0;
      }

      #minibia-copilot-panel .mc-row-three {
        display: grid;
        grid-template-columns: auto minmax(120px, 1fr) 72px;
        align-items: center;
        gap: 8px;
      }

      #minibia-copilot-panel .mc-row-three input[type="text"],
      #minibia-copilot-panel .mc-row-three input[type="number"] {
        min-width: 0;
      }

      #minibia-copilot-panel .mc-row-five {
        display: grid;
        grid-template-columns: auto 82px 72px 82px 72px;
        align-items: center;
        gap: 8px;
      }

      #minibia-copilot-panel .mc-row-five input[type="number"] {
        min-width: 0;
      }

      #minibia-copilot-panel .mc-heal-rule {
        padding: 9px;
        border: 1px solid rgba(224, 200, 148, 0.25);
        border-radius: 7px;
        background: rgba(0, 0, 0, 0.2);
        display: grid;
        gap: 8px;
      }

      #minibia-copilot-panel .mc-heal-rule-urgent {
        border-color: rgba(255, 179, 74, 0.55);
        background: rgba(117, 55, 14, 0.12);
      }

      #minibia-copilot-panel .mc-heal-rule-head {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-weight: 700;
        font-size: 12px;
        color: #f4e4c5;
      }

      #minibia-copilot-panel .mc-heal-rule-head span {
        color: #ffcf5a;
        font-size: 10px;
        font-weight: 700;
        white-space: nowrap;
      }

      #minibia-copilot-panel .mc-field-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      #minibia-copilot-panel .mc-field {
        display: grid;
        gap: 4px;
      }

      #minibia-copilot-panel .mc-field-compact {
        width: 96px;
        justify-self: end;
      }

      #minibia-copilot-panel .mc-field-label {
        color: #d3c49d;
        font-size: 11px;
      }

      #minibia-copilot-panel .mc-stack {
        display: grid;
        gap: 8px;
      }

      #minibia-copilot-panel .mc-inline {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 6px;
        align-items: center;
      }

      #minibia-copilot-panel .mc-list {
        display: grid;
        gap: 6px;
      }

      #minibia-copilot-panel .mc-list-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 6px;
        align-items: center;
        color: #d3c49d;
      }

      #minibia-copilot-panel .mc-creature-row {
        padding: 6px 8px;
        border: 1px solid rgba(224, 200, 148, 0.14);
        border-radius: 8px;
        background: rgba(255, 244, 212, 0.04);
      }

      #minibia-copilot-panel .mc-creature-name {
        color: #f7eccf;
        word-break: break-word;
      }

      #minibia-copilot-panel .mc-floor-label {
        margin-top: 4px;
        color: #e2cf9c;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }

      #minibia-copilot-panel #minibia-copilot-visible-creatures-list {
        max-height: 150px;
        overflow-y: auto;
        padding-right: 2px;
      }

      #minibia-copilot-panel #minibia-copilot-panic-trusted-list {
        max-height: 140px;
        overflow-y: auto;
        padding-right: 2px;
      }

      #minibia-copilot-panel #minibia-copilot-tracker-list,
      #minibia-copilot-panel #minibia-copilot-tracker-deaths {
        max-height: 360px;
        overflow-y: auto;
        padding-right: 4px;
        scrollbar-width: thin;
        scrollbar-color: rgba(224, 200, 148, 0.28) transparent;
      }

      #minibia-copilot-panel #minibia-copilot-tracker-list::-webkit-scrollbar,
      #minibia-copilot-panel #minibia-copilot-tracker-deaths::-webkit-scrollbar {
        width: 6px;
      }

      #minibia-copilot-panel #minibia-copilot-tracker-list::-webkit-scrollbar-thumb,
      #minibia-copilot-panel #minibia-copilot-tracker-deaths::-webkit-scrollbar-thumb {
        background: rgba(224, 200, 148, 0.22);
        border-radius: 4px;
      }

      #minibia-copilot-panel #minibia-copilot-tracker-list::-webkit-scrollbar-thumb:hover,
      #minibia-copilot-panel #minibia-copilot-tracker-deaths::-webkit-scrollbar-thumb:hover {
        background: rgba(224, 200, 148, 0.38);
      }

      #minibia-copilot-panel .mc-small-button {
        width: auto;
        padding: 4px 8px;
        border-radius: 6px;
      }

      #minibia-copilot-panel .mc-small-note {
        color: #b7a67d;
        font-size: 11px;
      }

      #minibia-copilot-panel .mc-note {
        margin-top: 8px;
        color: #b7a67d;
        font-size: 11px;
      }

      @media (max-width: 420px) {
        #minibia-copilot-panel {
          width: calc(100vw - 24px);
          right: 12px;
          top: 12px;
        }
      }
    `;
    document.head.appendChild(style);

    const panel = document.createElement("div");
    panel.id = "minibia-copilot-panel";
    panel.innerHTML = `
      <div class="mc-titlebar">
        <div class="mc-title">Minibia <span class="mc-title-accent">Heim</span></div>
        <div class="mc-titlebar-actions">
          <button type="button" class="mc-icon-button" id="minibia-copilot-pause-toggle" aria-label="Pausa el Bot" title="Pause all bot actions">⏸</button>
          <button type="button" class="mc-icon-button" id="minibia-copilot-reload" aria-label="Recargar bot" title="Reload bot">⟳</button>
          <button type="button" class="mc-icon-button" id="minibia-copilot-collapse" aria-label="Minimizar panel" title="Minimize">−</button>
        </div>
      </div>
      <div class="mc-hero" id="minibia-copilot-hero">
        <img src="https://minibia.com/png/minibia-mascot.png" alt="Minibia" referrerpolicy="no-referrer" onerror="this.parentElement.hidden=true" />
      </div>
      <div class="mc-tabs" id="minibia-copilot-tabs">
        <button type="button" class="mc-tab-button" data-tab="status"><span class="mc-tab-icon">⚡</span><span>Status</span></button>
        <button type="button" class="mc-tab-button" data-tab="combat"><span class="mc-tab-icon">⚔</span><span>Combat</span></button>
        <button type="button" class="mc-tab-button" data-tab="survival"><span class="mc-tab-icon">❤</span><span>Survival</span></button>
        <button type="button" class="mc-tab-button" data-tab="utility"><span class="mc-tab-icon">⚙</span><span>Utility</span></button>
        <button type="button" class="mc-tab-button" data-tab="navigation"><span class="mc-tab-icon">🗺</span><span>Navigate</span></button>
        <button type="button" class="mc-tab-button" data-tab="safely"><span class="mc-tab-icon">⚙</span><span>Safely</span></button>
      </div>

      <div class="mc-body">

        <div class="mc-tab-pane" data-tab="status" hidden>
         
          <div class="mc-snapshot" id="minibia-copilot-snapshot">
            <div class="mc-stat"><span class="mc-stat-label">HP</span><span class="mc-stat-value" data-tone="hp" id="minibia-copilot-snapshot-hp">—</span></div>
            <div class="mc-stat"><span class="mc-stat-label">Mana</span><span class="mc-stat-value" data-tone="mana" id="minibia-copilot-snapshot-mana">—</span></div>
            <div class="mc-stat"><span class="mc-stat-label">Lvl</span><span class="mc-stat-value" data-tone="lvl" id="minibia-copilot-snapshot-level">—</span></div>
          </div>

          <div class="mc-section">
            <div class="mc-label">Hunt Analyzer</div>
            <div class="mc-stack">
              <div class="mc-small-note" id="minibia-copilot-hunt-status">Status: nada pa</div>
              <div class="mc-hunt-grid" id="minibia-copilot-hunt-stats" hidden>
                <div class="mc-hunt-cell"><span class="mc-field-label">Tiempo</span><span data-key="elapsed">—</span></div>
                <div class="mc-hunt-cell"><span class="mc-field-label">XP / h</span><span data-key="xpPerHour">—</span></div>
                <div class="mc-hunt-cell"><span class="mc-field-label">Gold / h</span><span data-key="goldPerHour">—</span></div>
                <div class="mc-hunt-cell"><span class="mc-field-label">Kills / h</span><span data-key="killsPerHour">—</span></div>
                <div class="mc-hunt-cell"><span class="mc-field-label">Total XP</span><span data-key="xp">—</span></div>
                <div class="mc-hunt-cell"><span class="mc-field-label">Total Gold</span><span data-key="gold">—</span></div>
              </div>
              <div class="mc-small-note" id="minibia-copilot-hunt-top-monster">Top kill: —</div>
              <div class="mc-small-note" id="minibia-copilot-hunt-top-loot">Top loot: —</div>
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-hunt-autopoll" />
                <span>Auto-refresh cada 10 segundos</span>
              </label>
              <div class="mc-actions mc-actions-inline-three">
                <button type="button" class="mc-small-button" id="minibia-copilot-hunt-refresh">Refresh</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-hunt-start">Start</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-hunt-reset">Reset</button>
              </div>
              <div class="mc-actions mc-actions-inline-two">
                <button type="button" class="mc-small-button" id="minibia-copilot-hunt-pause">Pause / Resume</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-hunt-stop">Stop</button>
              </div>
            </div>
          </div>


          <div class="mc-section">
            <div class="mc-label">X-Ray</div>
            <label class="mc-toggle">
              <input type="checkbox" id="minibia-copilot-xray-radar-enabled" />
              <span>Mostrar radar flotante (Battle List)</span>
            </label>
            <label class="mc-toggle">
              <input type="checkbox" id="minibia-copilot-xray-player-alerts" />
              <span>Avisar al entrar nuevos jugadores identificados</span>
            </label>
            <div class="mc-small-note" id="minibia-copilot-xray-radar-status">Radar inactivo</div>
            <div class="mc-small-note">El radar se arrastra desde su cabecera; ciérralo con ×. Solo muestra entradas de Battle List, aunque esté oculta.</div>
            <button type="button" class="mc-small-button" id="minibia-copilot-xray-overlay-toggle">Disable Overlay</button>
            <div class="mc-small-note" id="minibia-copilot-xray-overlay-status">Overlay: on</div>
            <label class="mc-field" for="minibia-copilot-xray-floor-select">
              <span class="mc-field-label">Floor</span>
              <select id="minibia-copilot-xray-floor-select">
                <option value="all">All floors</option>
              </select>
            </label>
            <div class="mc-list" id="minibia-copilot-visible-creatures-list"></div>
          </div>
        </div>


        <div class="mc-tab-pane" data-tab="combat" hidden>
          <div class="mc-section">
            <div class="mc-label">Auto Attack</div>
             <div class="mc-stack">

              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-auto-attack-enabled" />
                <span>Enable Auto Attack</span>
              </label>

              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-auto-attack-melee" />
                <span>Melee Mode</span>
              </label>

              <label class="mc-field" for="minibia-bot-auto-attack-hotkey">
                <span class="mc-field-label">Target Hotkey (1-12)</span>
                <input type="number" id="minibia-bot-auto-attack-hotkey" min="1" max="12" placeholder="3" />
              </label>
              <label class="mc-field" for="minibia-copilot-auto-attack-rune-hotkey">
                <span class="mc-field-label">Rune Hotkey (1-12)</span>
                <input type="number" id="minibia-copilot-auto-attack-rune-hotkey" min="1" max="12" placeholder="4" />
              </label>
              <div class="mc-small-note">El modo cuerpo a cuerpo utiliza la tecla de acceso rápido para seleccionar un objetivo y luego se coloca junto a él.</div>
            </div>
          </div>

          <div class="mc-section">
            <div class="mc-label">Auto Utamo Vita</div>
            <label class="mc-toggle">
              <input type="checkbox" id="minibia-copilot-auto-magic-shield-enabled" />
              <span>Activar magic shield.</span>
            </label>
            <div class="mc-small-note">Lanza Utamo Vita siempre que no este activa.</div>
          </div>

          <div class="mc-section">
            <div class="mc-label">Auto Invisible</div>
            <label class="mc-toggle">
              <input type="checkbox" id="minibia-copilot-auto-invisible-enabled" />
              <span>Activar invisibility.</span>
            </label>
            <div class="mc-small-note">Lanza Utana Vid siempre que no este activa.</div>
          </div>
        </div>

        <div class="mc-tab-pane" data-tab="survival" hidden>
          <div class="mc-section">
            <div class="mc-label">Auto Heal</div>
            <div class="mc-stack">
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-auto-heal-enabled" />
                <span>Activar Auto Heal</span>
              </label>
              <div class="mc-heal-rule">
                <div class="mc-heal-rule-head">Curación normal <span>Prioridad 2</span></div>
                <div class="mc-field-grid">
                  <label class="mc-field" for="minibia-copilot-auto-heal-min-hp">
                    <span class="mc-field-label">Curar al llegar a HP (%)</span>
                    <input type="number" id="minibia-copilot-auto-heal-min-hp" min="0" max="100" step="1" placeholder="60" />
                  </label>
                  <label class="mc-field" for="minibia-copilot-auto-heal-hp-hotkey">
                    <span class="mc-field-label">Tecla (poción, magia o UH)</span>
                    <select id="minibia-copilot-auto-heal-hp-hotkey">
                    <option value="1">F1</option>
                    <option value="2">F2</option>
                    <option value="3">F3</option>
                    <option value="4">F4</option>
                    <option value="5">F5</option>
                    <option value="6">F6</option>
                    <option value="7">F7</option>
                    <option value="8">F8</option>
                    <option value="9">F9</option>
                    <option value="10">F10</option>
                    <option value="11">F11</option>
                    <option value="12">F12</option>
                    </select>
                  </label>
                </div>
              </div>
              <div class="mc-heal-rule mc-heal-rule-urgent">
                <div class="mc-heal-rule-head">Curación prioritaria <span>Prioridad 1</span></div>
                <label class="mc-toggle">
                  <input type="checkbox" id="minibia-copilot-auto-heal-priority-enabled" />
                  <span>Activar segunda curación</span>
                </label>
                <div class="mc-field-grid">
                  <label class="mc-field" for="minibia-copilot-auto-heal-priority-percent">
                    <span class="mc-field-label">Curar al llegar a HP (%)</span>
                    <input type="number" id="minibia-copilot-auto-heal-priority-percent" min="0" max="100" step="1" placeholder="35" />
                  </label>
                  <label class="mc-field" for="minibia-copilot-auto-heal-priority-hotkey">
                    <span class="mc-field-label">Tecla prioritaria</span>
                    <select id="minibia-copilot-auto-heal-priority-hotkey">
                    <option value="1">F1</option>
                    <option value="2">F2</option>
                    <option value="3">F3</option>
                    <option value="4">F4</option>
                    <option value="5">F5</option>
                    <option value="6">F6</option>
                    <option value="7">F7</option>
                    <option value="8">F8</option>
                    <option value="9">F9</option>
                    <option value="10">F10</option>
                    <option value="11">F11</option>
                    <option value="12">F12</option>
                    </select>
                  </label>
                </div>
                <div class="mc-small-note">Si ambas condiciones se cumplen, se usa primero esta tecla.</div>
              </div>
              <div class="mc-field-grid">
                <label class="mc-field" for="minibia-copilot-auto-heal-min-mana">
                  <span class="mc-field-label">Maná (%)</span>
                  <input type="number" id="minibia-copilot-auto-heal-min-mana" min="0" max="100" placeholder="25" />
                </label>
                <label class="mc-field" for="minibia-copilot-auto-heal-mana-hotkey">
                  <span class="mc-field-label">Tecla de maná</span>
                  <select id="minibia-copilot-auto-heal-mana-hotkey">
                    <option value="1">F1</option>
                    <option value="2">F2</option>
                    <option value="3">F3</option>
                    <option value="4">F4</option>
                    <option value="5">F5</option>
                    <option value="6">F6</option>
                    <option value="7">F7</option>
                    <option value="8">F8</option>
                    <option value="9">F9</option>
                    <option value="10">F10</option>
                    <option value="11">F11</option>
                    <option value="12">F12</option>
                  </select>
                </label>
              </div>
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-auto-heal-mana-enabled" />
                <span>Usar pociones de maná (opcional)</span>
              </label>
              <div class="mc-small-note" id="minibia-copilot-auto-heal-status">Estado: esperando datos</div>
            </div>
          </div>

          <div class="mc-section">
            <div class="mc-label">Equip Ring</div>
            <div class="mc-stack">
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-equip-ring-enabled" />
                <span>Activar Equip Ring</span>
              </label>
              <label class="mc-field" for="minibia-copilot-equip-ring-type">
                <span class="mc-field-label">Ring:</span>
                <select id="minibia-copilot-equip-ring-type">
                  <option value="">Any ring</option>
                  <option value="life ring">Life Ring</option>
                  <option value="ring of healing">Ring of Healing</option>
                  <option value="energy ring">Energy Ring</option>
                  <option value="power ring">Power Ring</option>
                  <option value="time ring">Time Ring</option>
                  <option value="axe ring">Axe Ring</option>
                  <option value="sword ring">Sword Ring</option>
                  <option value="club ring">Club Ring</option>
                  <option value="dwarven ring">Dwarven Ring</option>
                  <option value="stealth ring">Stealth Ring</option>
                  <option value="gold ring">Gold Ring</option>
                  <option value="wedding ring">Wedding Ring</option>
                </select>
              </label>
              <label class="mc-field" for="minibia-copilot-equip-ring-custom">
                <span class="mc-field-label">Custom Ring</span>
                <input type="text" id="minibia-copilot-equip-ring-custom" placeholder="ej. might ring" />
              </label>
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-equip-ring-autoswap" />
                <span>Intercambio Automatico del anillo equivocado</span>
              </label>
              <div class="mc-small-note">Utiliza el anillo selecionado, El cambio automatico requiere un espacio vacio en la mochila.</div>
            </div>
          </div>

          <div class="mc-section">
            <div class="mc-label">Equip Amulet</div>
            <div class="mc-stack">
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-equip-amulet-enabled" />
                <span>Activar Equip Amulet</span>
              </label>
              <label class="mc-field" for="minibia-copilot-equip-amulet-type">
                <span class="mc-field-label">Amulet:</span>
                <select id="minibia-copilot-equip-amulet-type">
                  <option value="">Any amulet</option>
                  <option value="stone skin amulet">Stone Skin Amulet</option>
                  <option value="amulet of loss">Amulet of Loss</option>
                  <option value="sacred tree amulet">Sacred Tree Amulet</option>
                  <option value="dragon necklace">Dragon Necklace</option>
                  <option value="elven amulet">Elven Amulet</option>
                  <option value="garlic necklace">Garlic Necklace</option>
                  <option value="protection amulet">Protection Amulet</option>
                  <option value="strange talisman">Strange Talisman</option>
                  <option value="silver amulet">Silver Amulet</option>
                  <option value="bronze amulet">Bronze Amulet</option>
                  <option value="scarab amulet">Scarab Amulet</option>
                </select>
              </label>
              <label class="mc-field" for="minibia-copilot-equip-amulet-custom">
                <span class="mc-field-label">Custom Amulet</span>
                <input type="text" id="minibia-copilot-equip-amulet-custom" placeholder="ej. might necklace" />
              </label>
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-equip-amulet-autoswap" />
                <span>Intercambio Automatico del amuleto equivocado</span>
              </label>
              <div class="mc-small-note">Por defecto usa el Stone Skin Amulet. El cambio automatico requiere un espacio vacio en la mochila.</div>
            </div>
          </div>
        </div>


        <div class="mc-tab-pane" data-tab="utility" hidden>
          <div class="mc-section">
            <div class="mc-label">Magic Level Trainer</div>
            <div class="mc-stack">
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-rune-enabled" />
                <span>Activar ML Trainer</span>
              </label>
              <div class="mc-heal-rule">
                <div class="mc-heal-rule-head">Entrenamiento de magia</div>
                <div class="mc-field-grid">
                  <label class="mc-field" for="minibia-copilot-rune-mana-percent">
                    <span class="mc-field-label">Usar con (%) de maná</span>
                    <input type="number" id="minibia-copilot-rune-mana-percent" min="1" max="100" step="1" value="90" />
                  </label>
                  <label class="mc-field" for="minibia-copilot-rune-hotkey">
                    <span class="mc-field-label">Tecla del hechizo</span>
                    <select id="minibia-copilot-rune-hotkey">
                      <option value="1">F1</option>
                      <option value="2">F2</option>
                      <option value="3">F3</option>
                      <option value="4">F4</option>
                      <option value="5">F5</option>
                      <option value="6">F6</option>
                      <option value="7">F7</option>
                      <option value="8">F8</option>
                      <option value="9">F9</option>
                      <option value="10">F10</option>
                      <option value="11">F11</option>
                      <option value="12">F12</option>
                    </select>
                  </label>
                </div>
              </div>
              <div class="mc-small-note" id="minibia-copilot-rune-status">Estado: inactivo</div>
            </div>
          </div>

          <div class="mc-section">
            <div class="mc-label">Auto Eat</div>
            <label class="mc-toggle">
              <input type="checkbox" id="minibia-copilot-auto-eat-enabled" />
              <span>Activar Auto Eat</span>
            </label>
            <div class="mc-heal-rule">
              <div class="mc-heal-rule-head">Comida automática</div>
              <div class="mc-field-grid">
                <label class="mc-field" for="minibia-copilot-auto-eat-hotkey">
                  <span class="mc-field-label">Tecla de comida</span>
                  <select id="minibia-copilot-auto-eat-hotkey">
                      <option value="1">F1</option>
                      <option value="2">F2</option>
                      <option value="3">F3</option>
                      <option value="4">F4</option>
                      <option value="5">F5</option>
                      <option value="6">F6</option>
                      <option value="7">F7</option>
                      <option value="8">F8</option>
                      <option value="9">F9</option>
                      <option value="10">F10</option>
                      <option value="11">F11</option>
                      <option value="12">F12</option>
                  </select>
                </label>
              </div>
            </div>
            <div class="mc-small-note" id="minibia-copilot-auto-eat-status">Estado: inactivo</div>
          </div>
        </div>

        <div class="mc-tab-pane" data-tab="safely" hidden>
          <div class="mc-section">
            <div class="mc-label" id="minibia-copilot-home">Lugar Seguro: no asignado</div>
            <div class="mc-stack">
              <button type="button" id="minibia-copilot-set-home">Asignar Lugar Seguro</button>
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-panic-unknown" />
                <span>Activar con jugador desconocido.</span>
              </label>
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-panic-health" />
                <span>Activar al perder vida.</span>
              </label>
              <label class="mc-toggle">
                <input type="checkbox" id="minibia-copilot-panic-return" />
                <span>Regreso automatico.</span>
              </label>
              <div class="mc-field-label">Jugadores Conocidos</div>
              <div class="mc-inline">
                <input type="text" id="minibia-copilot-panic-trusted-input" placeholder="Agregar Nombre" />
                <button type="button" class="mc-small-button" id="minibia-copilot-panic-trusted-add">Add</button>
              </div>
              <div class="mc-list" id="minibia-copilot-panic-trusted-list"></div>
            </div>
          </div>

          <div class="mc-section">
            <div class="mc-label">Alerta de GM</div>
            <div class="mc-stack">
              <div class="mc-inline">
                <input type="text" id="minibia-copilot-panic-gm-input" placeholder="Agregar Nombre Gm o God" />
                <button type="button" class="mc-small-button" id="minibia-copilot-panic-gm-add">Add</button>
              </div>
              <div class="mc-list" id="minibia-copilot-panic-gm-list"></div>
            </div>
          </div>
          <div class="mc-section">
           <div class="mc-label">AntiBot Protection</div>
            <div class="mc-stack">
            <label class="mc-toggle">
                 <input
                   type="checkbox"
                   id="minibia-copilot-antibot-enabled"/>
                 <span>Activar AntiBot</span>
               </label>

          <div class="mc-small-note" id="minibia-copilot-antibot-status">
            Estado: detenido
         </div>

          <div class="mc-small-note" id="minibia-copilot-antibot-hooks">
            Detección: sin inicializar
         </div>

         <div class="mc-small-note">
            Detecta mensajes de comprobación AntiBot y genera
            una alerta sonora y visual. La comprobación debe
              resolverse manualmente.
            </div>
          </div>
        </div>        


        </div>

        <div class="mc-tab-pane" data-tab="navigation" hidden>
          <div class="mc-section">
            <div class="mc-label">Cave Bot</div>
            <div class="mc-stack">
              <label class="mc-field" for="minibia-copilot-cave-preset-select">
                <span class="mc-field-label">Cave Activa</span>
                <select id="minibia-copilot-cave-preset-select"></select>
              </label>
              <div class="mc-actions mc-actions-inline-two">
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-preset-new">Nueva Cave</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-preset-delete">Eliminar</button>
              </div>
              <div class="mc-field-label">Registrar punto de referencia en la ubicación actual</div>
              <div class="mc-actions mc-actions-inline-two">
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-record">+ Nodo</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-record-stand">+ Pararse</button>
              </div>
              <div class="mc-actions mc-actions-inline-three">
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-record-rope">+ Cuerda</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-record-ladder">+ Escalera</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-record-shovel">+ Pala</button>
              </div>
              <div class="mc-actions mc-actions-inline-two">
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-record-use">+ Usar Piso</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-remove-last">Eliminar Ultimo</button>
              </div>
              <div class="mc-small-note" id="minibia-copilot-cave-closest">Inicio cercano: sin puntos de ruta</div>
              <div class="mc-small-note" id="minibia-copilot-cave-transition-status">Transiciones aprendidas: ninguno</div>
              <div class="mc-actions mc-actions-inline-two">
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-start">Inicio</button>
                <button type="button" class="mc-small-button" id="minibia-copilot-cave-stop">Detener</button>
              </div>
              <div class="mc-small-note" id="minibia-copilot-cave-status">Status: no waypoints</div>
            </div>
          </div>
        </div>



      </div>
    `;
    document.body.appendChild(panel);

    const unlockAudio = () => {
      bot.unlockAudio?.();
    };

    panel.addEventListener("pointerdown", unlockAudio, { passive: true });
    panel.addEventListener("keydown", unlockAudio);

    bot.addCleanup(() => {
      panel.removeEventListener("pointerdown", unlockAudio);
      panel.removeEventListener("keydown", unlockAudio);
    });

    applySavedPanelPosition(panel);
    enableDrag(panel);
    setPanelCollapsed(panel, getSavedPanelCollapsed());

    const runeHotkeyInput = panel.querySelector("#minibia-copilot-rune-hotkey");
    const runeManaPercentInput = panel.querySelector("#minibia-copilot-rune-mana-percent");
    const runeEnabledInput = panel.querySelector("#minibia-copilot-rune-enabled");
    const autoEatEnabledInput = panel.querySelector("#minibia-copilot-auto-eat-enabled");
    const autoEatHotkeyInput = panel.querySelector("#minibia-copilot-auto-eat-hotkey");
    const autoInvisibleEnabledInput = panel.querySelector("#minibia-copilot-auto-invisible-enabled");
    const autoMagicShieldEnabledInput = panel.querySelector("#minibia-copilot-auto-magic-shield-enabled");
    const equipRingEnabledInput = panel.querySelector("#minibia-copilot-equip-ring-enabled");
    const equipRingTypeSelect = panel.querySelector("#minibia-copilot-equip-ring-type");
    const equipRingCustomInput = panel.querySelector("#minibia-copilot-equip-ring-custom");
    const equipRingAutoSwapInput = panel.querySelector("#minibia-copilot-equip-ring-autoswap");
    const equipAmuletEnabledInput = panel.querySelector("#minibia-copilot-equip-amulet-enabled");
    const equipAmuletTypeSelect = panel.querySelector("#minibia-copilot-equip-amulet-type");
    const equipAmuletCustomInput = panel.querySelector("#minibia-copilot-equip-amulet-custom");
    const equipAmuletAutoSwapInput = panel.querySelector("#minibia-copilot-equip-amulet-autoswap");
    const alphaWatchEnabledInput = panel.querySelector("#minibia-copilot-alpha-watch-enabled");
    const antiBotEnabledInput = panel.querySelector("#minibia-copilot-antibot-enabled");
    const fightOpenButton = panel.querySelector("#minibia-copilot-fight-open");
    if (fightOpenButton) {
      fightOpenButton.addEventListener("click", () => openFightModal());
    }
    const lootbagEnabledInput = panel.querySelector("#minibia-copilot-lootbag-enabled");
    const lootbagInput = panel.querySelector("#minibia-copilot-lootbag-input");
    const lootbagAddButton = panel.querySelector("#minibia-copilot-lootbag-add");
    const lootbagList = panel.querySelector("#minibia-copilot-lootbag-list");
    const lootbagDropNowButton = panel.querySelector("#minibia-copilot-lootbag-drop-now");
    const lootbagClearButton = panel.querySelector("#minibia-copilot-lootbag-clear");

    if (lootbagEnabledInput) {
      lootbagEnabledInput.addEventListener("change", () => {
        if (lootbagEnabledInput.checked) {
          bot.lootbag?.start?.();
        } else {
          bot.lootbag?.stop?.();
        }
        refreshLootbagStatus();
      });
    }

    function addLootbagItemFromInput() {
      const name = lootbagInput?.value?.trim() || "";
      if (!name) return;
      bot.lootbag?.addItem?.(name);
      if (lootbagInput) lootbagInput.value = "";
      refreshLootbagStatus();
    }

    if (lootbagAddButton) {
      lootbagAddButton.addEventListener("click", addLootbagItemFromInput);
    }
    if (lootbagInput) {
      lootbagInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          addLootbagItemFromInput();
        }
      });
    }

    if (lootbagList) {
      lootbagList.addEventListener("click", (event) => {
        const removeTarget = event.target.closest("[data-lootbag-remove]");
        if (!removeTarget) return;
        const name = removeTarget.getAttribute("data-lootbag-remove");
        if (!name) return;
        bot.lootbag?.removeItem?.(name);
        refreshLootbagStatus();
      });
    }

    if (lootbagDropNowButton) {
      lootbagDropNowButton.addEventListener("click", () => {
        bot.lootbag?.dropNow?.();
        window.setTimeout(refreshLootbagStatus, 200);
      });
    }

    if (lootbagClearButton) {
      lootbagClearButton.addEventListener("click", () => {
        bot.lootbag?.updateConfig?.({ items: [] });
        refreshLootbagStatus();
      });
    }

    const trackerEnabledInput = panel.querySelector("#minibia-copilot-tracker-enabled");
    const trackerIntervalInput = panel.querySelector("#minibia-copilot-tracker-interval");
    const trackerAddInput = panel.querySelector("#minibia-copilot-tracker-add-input");
    const trackerAddButton = panel.querySelector("#minibia-copilot-tracker-add");
    const trackerList = panel.querySelector("#minibia-copilot-tracker-list");
    const trackerRefreshButton = panel.querySelector("#minibia-copilot-tracker-refresh");
    const trackerClearButton = panel.querySelector("#minibia-copilot-tracker-clear");
    const autoHealEnabledInput = panel.querySelector("#minibia-copilot-auto-heal-enabled");
    const autoHealMinHpInput = panel.querySelector("#minibia-copilot-auto-heal-min-hp");
    const autoHealHpHotkeyInput = panel.querySelector("#minibia-copilot-auto-heal-hp-hotkey");
    const autoHealPriorityEnabledInput = panel.querySelector("#minibia-copilot-auto-heal-priority-enabled");
    const autoHealPriorityPercentInput = panel.querySelector("#minibia-copilot-auto-heal-priority-percent");
    const autoHealPriorityHotkeyInput = panel.querySelector("#minibia-copilot-auto-heal-priority-hotkey");
    const autoHealMinManaInput = panel.querySelector("#minibia-copilot-auto-heal-min-mana");
    const autoHealManaEnabledInput = panel.querySelector("#minibia-copilot-auto-heal-mana-enabled");
    const autoHealManaHotkeyInput = panel.querySelector("#minibia-copilot-auto-heal-mana-hotkey");
    const autoAttackEnabledInput = panel.querySelector("#minibia-copilot-auto-attack-enabled");
    const autoAttackMeleeInput = panel.querySelector("#minibia-copilot-auto-attack-melee");
    const autoAttackRuneHotkeyInput = panel.querySelector("#minibia-copilot-auto-attack-rune-hotkey");
    const autoAttackSafeDistanceInput = panel.querySelector("#minibia-copilot-auto-attack-safe-distance");
    const autoAttackKiteInput = panel.querySelector("#minibia-copilot-auto-attack-kite");
    const talkEnabledInput = panel.querySelector("#minibia-copilot-talk-enabled");
    const talkApiKeyInput = panel.querySelector("#minibia-copilot-talk-api-key");
    const talkPromptInput = panel.querySelector("#minibia-copilot-talk-prompt");
    const panicGmNameInput = panel.querySelector("#minibia-copilot-panic-gm-input");
    const panicGmAddButton = panel.querySelector("#minibia-copilot-panic-gm-add");
    const panicUnknownInput = panel.querySelector("#minibia-copilot-panic-unknown");
    const panicHealthInput = panel.querySelector("#minibia-copilot-panic-health");
    const panicReturnInput = panel.querySelector("#minibia-copilot-panic-return");
    const panicTrustedInput = panel.querySelector("#minibia-copilot-panic-trusted-input");
    const panicTrustedAddButton = panel.querySelector("#minibia-copilot-panic-trusted-add");
    const xrayRadarToggle = panel.querySelector("#minibia-copilot-xray-radar-enabled");
    const xrayPlayerAlertsToggle = panel.querySelector("#minibia-copilot-xray-player-alerts");
    const xrayOverlayButton = panel.querySelector("#minibia-copilot-xray-overlay-toggle");
    const xrayFloorSelect = panel.querySelector("#minibia-copilot-xray-floor-select");
    const collapseButton = panel.querySelector("#minibia-copilot-collapse");
    const reloadButton = panel.querySelector("#minibia-copilot-reload");
    const cavePauseToggle = panel.querySelector("#minibia-copilot-pause-toggle");
    const caveRecordButton = panel.querySelector("#minibia-copilot-cave-record");
    const caveRemoveLastButton = panel.querySelector("#minibia-copilot-cave-remove-last");
    const caveStartButton = panel.querySelector("#minibia-copilot-cave-start");
    const caveStopButton = panel.querySelector("#minibia-copilot-cave-stop");
    const cavePresetSelect = panel.querySelector("#minibia-copilot-cave-preset-select");
    const cavePresetNewButton = panel.querySelector("#minibia-copilot-cave-preset-new");
    const cavePresetDeleteButton = panel.querySelector("#minibia-copilot-cave-preset-delete");
    const caveRecordRopeButton = panel.querySelector("#minibia-copilot-cave-record-rope");
    const caveRecordLadderButton = panel.querySelector("#minibia-copilot-cave-record-ladder");
    const caveRecordShovelButton = panel.querySelector("#minibia-copilot-cave-record-shovel");
    const caveRecordUseButton = panel.querySelector("#minibia-copilot-cave-record-use");
    const caveRecordStandButton = panel.querySelector("#minibia-copilot-cave-record-stand");
    const magicWallEnabledInput = panel.querySelector("#minibia-copilot-magic-wall-enabled");
    const magicWallAudioInput = panel.querySelector("#minibia-copilot-magic-wall-audio");
    const magicWallDurationInput = panel.querySelector("#minibia-copilot-magic-wall-duration");
    const magicWallLeadInput = panel.querySelector("#minibia-copilot-magic-wall-lead");
    const huntRefreshButton = panel.querySelector("#minibia-copilot-hunt-refresh");
    const huntStartButton = panel.querySelector("#minibia-copilot-hunt-start");
    const huntStopButton = panel.querySelector("#minibia-copilot-hunt-stop");
    const huntResetButton = panel.querySelector("#minibia-copilot-hunt-reset");
    const huntPauseButton = panel.querySelector("#minibia-copilot-hunt-pause");
    const huntAutoPollInput = panel.querySelector("#minibia-copilot-hunt-autopoll");

    if (collapseButton) {
      collapseButton.addEventListener("click", () => {
        const isCollapsed = panel.dataset.collapsed === "true";
        setPanelCollapsed(panel, !isCollapsed);
      });
    }

    if (reloadButton) {
      reloadButton.addEventListener("click", () => {
        window.minibiaCopilotReload?.();
      });
    }

    function refreshPauseToggle() {
      if (!cavePauseToggle) return;
      const paused = typeof bot.isAllPaused === "function"
        ? bot.isAllPaused()
        : !!bot.cave?.isPaused?.();
      cavePauseToggle.textContent = paused ? "▶" : "⏸";
      cavePauseToggle.dataset.paused = paused ? "true" : "false";
      cavePauseToggle.setAttribute("title", paused ? "Resume all bot actions" : "Pause all bot actions");
      cavePauseToggle.setAttribute("aria-label", paused ? "Resume all bot actions" : "Pause all bot actions");
    }

    if (cavePauseToggle) {
      cavePauseToggle.addEventListener("click", () => {
        if (typeof bot.toggleAllPaused === "function") {
          bot.toggleAllPaused();
        } else if (bot.cave?.togglePause) {
          bot.cave.togglePause();
        }
        refreshPauseToggle();
        refreshCaveStatus();
      });
      refreshPauseToggle();
      const pauseTimerId = window.setInterval(refreshPauseToggle, 1000);
      bot.addCleanup(() => window.clearInterval(pauseTimerId));
    }

    function addTrustedName() {
      const rawName = panicTrustedInput?.value?.trim() || "";
      if (!rawName) {
        return;
      }

      const currentNames = bot.panic?.config?.trustedNames || [];
      const exists = currentNames.some(
        (name) => String(name).trim().toLowerCase() === rawName.toLowerCase()
      );

      if (!exists) {
        bot.panic.updateConfig({ trustedNames: [...currentNames, rawName] });
      }

      if (panicTrustedInput) {
        panicTrustedInput.value = "";
      }

      renderTrustedNames();
    }

    function addGameMasterName() {
      const rawName = panicGmNameInput?.value?.trim() || "";
      if (!rawName) {
        return;
      }

      const currentNames = bot.panic?.config?.gameMasterNames || [];
      const exists = currentNames.some(
        (name) => String(name).trim().toLowerCase() === rawName.toLowerCase()
      );

      if (!exists) {
        bot.panic.updateConfig({ gameMasterNames: [...currentNames, rawName] });
      }

      if (panicGmNameInput) {
        panicGmNameInput.value = "";
      }

      renderGameMasterNames();
    }

    if (panicGmAddButton) {
      panicGmAddButton.addEventListener("click", addGameMasterName);
    }

    if (panicGmNameInput) {
      panicGmNameInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          addGameMasterName();
        }
      });
    }

    if (panicTrustedAddButton) {
      panicTrustedAddButton.addEventListener("click", addTrustedName);
    }

    if (panicTrustedInput) {
      panicTrustedInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          addTrustedName();
        }
      });
    }

    if (runeHotkeyInput) {
      runeHotkeyInput.value = String(bot.rune?.config?.runeHotbarSlot ?? 3);
      runeHotkeyInput.addEventListener("change", () => {
        bot.rune?.updateConfig?.({ runeHotbarSlot: Number(runeHotkeyInput.value) });
        refreshRuneStatus();
      });
    }

    if (runeManaPercentInput) {
      runeManaPercentInput.value = String(bot.rune?.config?.minManaPercent ?? 90);
      runeManaPercentInput.addEventListener("change", () => {
        const minManaPercent = Math.min(100, Math.max(1, Number(runeManaPercentInput.value) || 90));
        runeManaPercentInput.value = String(minManaPercent);
        bot.rune?.updateConfig?.({ minManaPercent });
      });
    }

    if (runeEnabledInput) {
      runeEnabledInput.checked = !!bot.rune?.status?.().running;
      runeEnabledInput.addEventListener("change", () => {
        if (runeEnabledInput.checked) {
          bot.rune?.start?.({
            runeHotbarSlot: Number(runeHotkeyInput?.value || 3),
            minManaPercent: Number(runeManaPercentInput?.value || 90),
          });
        } else {
          bot.rune?.stop?.();
        }
        refreshRuneStatus();
      });
    }

    if (autoEatHotkeyInput) {
      autoEatHotkeyInput.value = String(bot.eat?.config?.eatHotbarSlot ?? 10);
      autoEatHotkeyInput.addEventListener("change", () => {
        const eatHotbarSlot = Math.min(12, Math.max(1, Number(autoEatHotkeyInput.value) || 10));
        autoEatHotkeyInput.value = String(eatHotbarSlot);
        bot.eat?.updateConfig?.({ eatHotbarSlot });
        refreshAutoEatStatus();
      });
    }

    if (autoEatEnabledInput) {
      autoEatEnabledInput.checked = !!bot.eat?.status?.().running;
      autoEatEnabledInput.addEventListener("change", () => {
        const eatHotbarSlot = Math.min(12, Math.max(1, Number(autoEatHotkeyInput?.value) || 10));
        if (autoEatEnabledInput.checked) {
          bot.eat?.start?.({ eatHotbarSlot });
        } else {
          bot.eat?.stop?.();
        }
        refreshAutoEatStatus();
      });
    }

    if (autoInvisibleEnabledInput) {
      autoInvisibleEnabledInput.checked = !!bot.invisible?.status?.().running;
      autoInvisibleEnabledInput.addEventListener("change", () => {
        if (autoInvisibleEnabledInput.checked) {
          bot.invisible.start();
        } else {
          bot.invisible.stop();
        }

        refreshAutoInvisibleStatus();
      });
    }

    if (autoMagicShieldEnabledInput) {
      autoMagicShieldEnabledInput.checked = !!bot.magicShield?.status?.().running;
      autoMagicShieldEnabledInput.addEventListener("change", () => {
        if (autoMagicShieldEnabledInput.checked) {
          bot.magicShield.start();
        } else {
          bot.magicShield.stop();
        }

        refreshAutoMagicShieldStatus();
      });
    }

    if (equipRingEnabledInput) {
      equipRingEnabledInput.checked = !!bot.equipRing?.status?.().running;
      equipRingEnabledInput.addEventListener("change", () => {
        if (equipRingEnabledInput.checked) {
          bot.equipRing.start();
        } else {
          bot.equipRing.stop();
        }

        refreshEquipRingStatus();
      });
    }

    const initialRingName = String(bot.equipRing?.config?.ringName || "").trim();
    const knownPresetValues = equipRingTypeSelect
      ? Array.from(equipRingTypeSelect.options).map((option) => option.value)
      : [];
    const initialIsPreset = knownPresetValues.includes(initialRingName.toLowerCase());
    if (equipRingTypeSelect) {
      equipRingTypeSelect.value = initialIsPreset ? initialRingName.toLowerCase() : "";
    }
    if (equipRingCustomInput) {
      equipRingCustomInput.value = initialIsPreset ? "" : initialRingName;
    }

    function applyRingName() {
      const custom = equipRingCustomInput?.value?.trim() || "";
      const preset = equipRingTypeSelect?.value?.trim() || "";
      bot.equipRing?.updateConfig?.({ ringName: custom || preset });
    }

    if (equipRingTypeSelect) {
      equipRingTypeSelect.addEventListener("change", applyRingName);
    }
    if (equipRingCustomInput) {
      equipRingCustomInput.addEventListener("change", applyRingName);
    }

    if (equipRingAutoSwapInput) {
      equipRingAutoSwapInput.checked = !!bot.equipRing?.config?.autoSwap;
      equipRingAutoSwapInput.addEventListener("change", () => {
        bot.equipRing?.updateConfig?.({ autoSwap: equipRingAutoSwapInput.checked });
      });
    }

    if (equipAmuletEnabledInput) {
      equipAmuletEnabledInput.checked = !!bot.equipAmulet?.status?.().running;
      equipAmuletEnabledInput.addEventListener("change", () => {
        if (equipAmuletEnabledInput.checked) {
          bot.equipAmulet?.start?.();
        } else {
          bot.equipAmulet?.stop?.();
        }
      });
    }

    const initialAmuletName = String(bot.equipAmulet?.config?.amuletName || "").trim();
    const amuletPresetValues = equipAmuletTypeSelect
      ? Array.from(equipAmuletTypeSelect.options).map((option) => option.value)
      : [];
    const initialAmuletIsPreset = amuletPresetValues.includes(initialAmuletName.toLowerCase());
    if (equipAmuletTypeSelect) {
      equipAmuletTypeSelect.value = initialAmuletIsPreset ? initialAmuletName.toLowerCase() : "";
    }
    if (equipAmuletCustomInput) {
      equipAmuletCustomInput.value = initialAmuletIsPreset ? "" : initialAmuletName;
    }

    function applyAmuletName() {
      const custom = equipAmuletCustomInput?.value?.trim() || "";
      const preset = equipAmuletTypeSelect?.value?.trim() || "";
      bot.equipAmulet?.updateConfig?.({ amuletName: custom || preset });
    }

    if (equipAmuletTypeSelect) {
      equipAmuletTypeSelect.addEventListener("change", applyAmuletName);
    }
    if (equipAmuletCustomInput) {
      equipAmuletCustomInput.addEventListener("change", applyAmuletName);
    }

    if (equipAmuletAutoSwapInput) {
      equipAmuletAutoSwapInput.checked = !!bot.equipAmulet?.config?.autoSwap;
      equipAmuletAutoSwapInput.addEventListener("change", () => {
        bot.equipAmulet?.updateConfig?.({ autoSwap: equipAmuletAutoSwapInput.checked });
      });
    }

    if (alphaWatchEnabledInput) {
      alphaWatchEnabledInput.addEventListener("change", () => {
        if (alphaWatchEnabledInput.checked) {
          bot.alphaWatch?.start?.();
        } else {
          bot.alphaWatch?.stop?.();
        }
        refreshAlphaWatchStatus();
      });
    }

    if (antiBotEnabledInput) {
  antiBotEnabledInput.checked =
    !!bot.antiBot?.status?.().running;

  antiBotEnabledInput.addEventListener("change", () => {
    if (antiBotEnabledInput.checked) {
      bot.antiBot?.start?.();
    } else {
      bot.antiBot?.stop?.();
    }

    refreshAntiBotStatus();
  });
}

    if (trackerEnabledInput) {
      trackerEnabledInput.addEventListener("change", () => {
        if (trackerEnabledInput.checked) {
          bot.tracker?.start?.();
        } else {
          bot.tracker?.stop?.();
        }
        refreshTrackerStatus();
      });
    }

    if (trackerIntervalInput) {
      trackerIntervalInput.addEventListener("change", () => {
        const seconds = Math.max(30, Math.min(600, Number(trackerIntervalInput.value) || 120));
        trackerIntervalInput.value = String(seconds);
        bot.tracker?.updateConfig?.({ pollIntervalMs: seconds * 1000 });
        refreshTrackerStatus();
      });
    }

    function addTrackedFromInput() {
      const name = trackerAddInput?.value?.trim() || "";
      if (!name) return;
      bot.tracker?.addTracked?.(name, activeTrackerSubtab);
      if (trackerAddInput) trackerAddInput.value = "";
      refreshTrackerStatus();
    }

    if (trackerAddButton) {
      trackerAddButton.addEventListener("click", addTrackedFromInput);
    }
    if (trackerAddInput) {
      trackerAddInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          addTrackedFromInput();
        }
      });
    }

    if (trackerList) {
      trackerList.addEventListener("click", (event) => {
        const removeTarget = event.target.closest("[data-tracker-remove]");
        if (removeTarget) {
          const name = removeTarget.getAttribute("data-tracker-remove");
          if (name) {
            bot.tracker?.removeTracked?.(name);
            refreshTrackerStatus();
          }
          return;
        }
        const swapTarget = event.target.closest("[data-tracker-swap]");
        if (swapTarget) {
          const name = swapTarget.getAttribute("data-tracker-swap");
          if (name) {
            const current = bot.tracker?.getPlayerCategory?.(name) || "enemy";
            const next = current === "enemy" ? "friendly" : "enemy";
            bot.tracker?.setCategory?.(name, next);
            refreshTrackerStatus();
          }
          return;
        }
      });
    }

    const trackerSubtabsHost = panel.querySelector("#minibia-copilot-tracker-subtabs");
    if (trackerSubtabsHost) {
      trackerSubtabsHost.querySelectorAll(".mc-subtab-button").forEach((button) => {
        button.addEventListener("click", () => setTrackerSubtab(button.dataset.subtab));
      });
    }

    if (trackerRefreshButton) {
      trackerRefreshButton.addEventListener("click", () => {
        bot.tracker?.pollOnce?.();
        window.setTimeout(refreshTrackerStatus, 500);
      });
    }

    if (trackerClearButton) {
      trackerClearButton.addEventListener("click", () => {
        bot.tracker?.clearDeaths?.();
        refreshTrackerStatus();
      });
    }

    if (caveRecordButton) {
      caveRecordButton.addEventListener("click", () => {
        bot.cave.addWaypointCurrentSpot();
        refreshCavePresetControls();
        refreshCaveClosestStatus();
        refreshCaveTransitionStatus();
      });
    }

    if (caveRemoveLastButton) {
      caveRemoveLastButton.addEventListener("click", () => {
        bot.cave.removeLastWaypoint();
        refreshCavePresetControls();
        refreshCaveStatus();
        refreshCaveClosestStatus();
        refreshCaveTransitionStatus();
      });
    }

    function bindCaveActionRecord(button, recorder) {
      if (!button) return;
      button.addEventListener("click", () => {
        recorder?.();
        refreshCavePresetControls();
        refreshCaveClosestStatus();
        refreshCaveTransitionStatus();
      });
    }

    bindCaveActionRecord(caveRecordRopeButton, () => bot.cave?.addRopeWaypointCurrentSpot?.());
    bindCaveActionRecord(caveRecordLadderButton, () => bot.cave?.addLadderWaypointCurrentSpot?.());
    bindCaveActionRecord(caveRecordShovelButton, () => bot.cave?.addShovelWaypointCurrentSpot?.());
    bindCaveActionRecord(caveRecordUseButton, () => bot.cave?.addUseWaypointCurrentSpot?.());
    bindCaveActionRecord(caveRecordStandButton, () => bot.cave?.addStandWaypointCurrentSpot?.());

    if (magicWallEnabledInput) {
      magicWallEnabledInput.addEventListener("change", () => {
        if (magicWallEnabledInput.checked) {
          bot.magicWall?.start?.();
        } else {
          bot.magicWall?.stop?.();
        }
        refreshMagicWallStatus();
      });
    }

    if (magicWallAudioInput) {
      magicWallAudioInput.addEventListener("change", () => {
        bot.magicWall?.updateConfig?.({ audioOnExpiry: !!magicWallAudioInput.checked });
        refreshMagicWallStatus();
      });
    }

    function applyMagicWallDuration() {
      if (!magicWallDurationInput) return;
      const seconds = Math.max(1, Math.min(120, Number(magicWallDurationInput.value) || 20));
      const status = bot.magicWall?.status?.();
      const next = (status?.config?.patternSpecs || []).map((spec) => {
        if (spec && String(spec.name || "").toLowerCase().includes("magic wall")) {
          return { ...spec, durationMs: seconds * 1000 };
        }
        return spec;
      });
      bot.magicWall?.updateConfig?.({ patternSpecs: next });
      refreshMagicWallStatus();
    }

    if (magicWallDurationInput) {
      magicWallDurationInput.addEventListener("change", applyMagicWallDuration);
    }

    if (magicWallLeadInput) {
      magicWallLeadInput.addEventListener("change", () => {
        const seconds = Math.max(0, Math.min(20, Number(magicWallLeadInput.value) || 3));
        bot.magicWall?.updateConfig?.({ flashLeadMs: seconds * 1000, audioLeadMs: seconds * 1000 });
        refreshMagicWallStatus();
      });
    }

    if (huntRefreshButton) {
      huntRefreshButton.addEventListener("click", () => {
        bot.hunt?.refresh?.();
        window.setTimeout(refreshHuntStatus, 300);
      });
    }
    if (huntStartButton) {
      huntStartButton.addEventListener("click", () => {
        bot.hunt?.startSession?.();
        window.setTimeout(refreshHuntStatus, 300);
      });
    }
    if (huntStopButton) {
      huntStopButton.addEventListener("click", () => {
        bot.hunt?.stopSession?.();
        window.setTimeout(refreshHuntStatus, 300);
      });
    }
    if (huntResetButton) {
      huntResetButton.addEventListener("click", () => {
        bot.hunt?.resetSession?.();
        window.setTimeout(refreshHuntStatus, 300);
      });
    }
    if (huntPauseButton) {
      huntPauseButton.addEventListener("click", () => {
        const info = bot.hunt?.getLastInfo?.();
        if (info?.paused) {
          bot.hunt?.resumeSession?.();
        } else {
          bot.hunt?.pauseSession?.();
        }
        window.setTimeout(refreshHuntStatus, 300);
      });
    }
    if (huntAutoPollInput) {
      huntAutoPollInput.addEventListener("change", () => {
        bot.hunt?.updateConfig?.({ autoPoll: huntAutoPollInput.checked });
        refreshHuntStatus();
      });
    }

    if (caveStartButton) {
      caveStartButton.addEventListener("click", () => {
        bot.cave.start();
        refreshCavePresetControls();
        refreshCaveStatus();
        refreshCaveClosestStatus();
        refreshCaveTransitionStatus();
      });
    }

    if (caveStopButton) {
      caveStopButton.addEventListener("click", () => {
        bot.cave.stop();
        refreshCavePresetControls();
        refreshCaveStatus();
        refreshCaveClosestStatus();
        refreshCaveTransitionStatus();
      });
    }

    if (cavePresetSelect) {
      cavePresetSelect.addEventListener("change", () => {
        const name = cavePresetSelect.value || "";
        const activePresetName = bot.cave?.getActivePresetName?.() || "";
        if (!name || name === activePresetName) {
          refreshCavePresetControls();
          return;
        }

        const loadedPreset = bot.cave.loadPreset(name);
        refreshCavePresetControls();
        refreshCaveStatus();
        refreshCaveClosestStatus();
        refreshCaveTransitionStatus();
      });
    }

    if (cavePresetNewButton) {
      cavePresetNewButton.addEventListener("click", () => {
        const name = window.prompt("Name the new cave preset:");
        if (name == null) {
          return;
        }

        const createdPreset = bot.cave.createPreset(name);
        if (!createdPreset) {
          return;
        }

        refreshCavePresetControls();
        refreshCaveStatus();
        refreshCaveClosestStatus();
        refreshCaveTransitionStatus();
      });
    }

    if (cavePresetDeleteButton) {
      cavePresetDeleteButton.addEventListener("click", () => {
        const name = cavePresetSelect?.value || "";
        if (!name) {
          return;
        }

        const deleted = bot.cave.deletePreset(name);
        if (!deleted) {
          return;
        }

        refreshCavePresetControls();
        refreshCaveStatus();
        refreshCaveClosestStatus();
        refreshCaveTransitionStatus();
      });
    }

    if (autoHealMinHpInput) {
      autoHealMinHpInput.value = String(bot.heal?.config?.minHpPercent ?? 60);
      autoHealMinHpInput.addEventListener("change", () => {
        const minHpPercent = Math.min(100, Math.max(0, Number(autoHealMinHpInput.value) || 0));
        autoHealMinHpInput.value = String(minHpPercent);
        bot.heal.updateConfig({ minHpPercent });
      });
    }

    if (autoHealPriorityEnabledInput) {
      autoHealPriorityEnabledInput.checked = !!bot.heal?.config?.priorityHealEnabled;
      autoHealPriorityEnabledInput.addEventListener("change", () => {
        bot.heal.updateConfig({ priorityHealEnabled: autoHealPriorityEnabledInput.checked });
        refreshAutoHealStatus();
      });
    }

    if (autoHealPriorityPercentInput) {
      autoHealPriorityPercentInput.value = String(bot.heal?.config?.priorityHpPercent ?? 35);
      autoHealPriorityPercentInput.addEventListener("change", () => {
        const priorityHpPercent = Math.min(100, Math.max(0, Number(autoHealPriorityPercentInput.value) || 0));
        autoHealPriorityPercentInput.value = String(priorityHpPercent);
        bot.heal.updateConfig({ priorityHpPercent });
        refreshAutoHealStatus();
      });
    }

    if (autoHealPriorityHotkeyInput) {
      autoHealPriorityHotkeyInput.value = String(bot.heal?.config?.priorityHotbarSlot ?? 3);
      autoHealPriorityHotkeyInput.addEventListener("change", () => {
        const priorityHotbarSlot = Math.min(12, Math.max(1, Number(autoHealPriorityHotkeyInput.value) || 3));
        autoHealPriorityHotkeyInput.value = String(priorityHotbarSlot);
        bot.heal.updateConfig({ priorityHotbarSlot });
        refreshAutoHealStatus();
      });
    }

    if (autoHealHpHotkeyInput) {
      autoHealHpHotkeyInput.value = String(bot.heal?.config?.hpHotbarSlot ?? 1);
      autoHealHpHotkeyInput.addEventListener("change", () => {
        const hpHotbarSlot = Math.min(12, Math.max(1, Number(autoHealHpHotkeyInput.value) || 1));
        autoHealHpHotkeyInput.value = String(hpHotbarSlot);
        bot.heal.updateConfig({ hpHotbarSlot });
      });
    }

    if (autoHealMinManaInput) {
      autoHealMinManaInput.value = String(bot.heal?.config?.minManaPercent ?? 25);
      autoHealMinManaInput.addEventListener("change", () => {
        const minManaPercent = Math.min(100, Math.max(0, Number(autoHealMinManaInput.value) || 0));
        autoHealMinManaInput.value = String(minManaPercent);
        bot.heal.updateConfig({ minManaPercent });
      });
    }

    if (autoHealManaEnabledInput) {
      autoHealManaEnabledInput.checked = !!bot.heal?.config?.manaEnabled;
      autoHealManaEnabledInput.addEventListener("change", () => {
        bot.heal.updateConfig({ manaEnabled: autoHealManaEnabledInput.checked });
      });
    }

    if (autoHealManaHotkeyInput) {
      autoHealManaHotkeyInput.value = String(bot.heal?.config?.manaHotbarSlot ?? 1);
      autoHealManaHotkeyInput.addEventListener("change", () => {
        const manaHotbarSlot = Math.min(12, Math.max(1, Number(autoHealManaHotkeyInput.value) || 1));
        autoHealManaHotkeyInput.value = String(manaHotbarSlot);
        bot.heal.updateConfig({ manaHotbarSlot });
      });
    }

    if (autoHealEnabledInput) {
      autoHealEnabledInput.checked = !!bot.heal?.status?.().running;
      autoHealEnabledInput.addEventListener("change", () => {
        const minHpPercent = Math.min(100, Math.max(0,
          Number(autoHealMinHpInput?.value ?? bot.heal.config.minHpPercent)
        ));
        const hpHotbarSlot = Math.min(
          12,
          Math.max(1, Number(autoHealHpHotkeyInput?.value) || bot.heal.config.hpHotbarSlot || 1)
        );
        const minManaPercent = Math.min(100, Math.max(0,
          Number(autoHealMinManaInput?.value ?? bot.heal.config.minManaPercent)
        ));
        const manaEnabled = !!autoHealManaEnabledInput?.checked;
        const priorityHealEnabled = !!autoHealPriorityEnabledInput?.checked;
        const priorityHpPercent = Math.min(100, Math.max(0,
          Number(autoHealPriorityPercentInput?.value ?? bot.heal.config.priorityHpPercent ?? 35)
        ));
        const priorityHotbarSlot = Math.min(12, Math.max(1,
          Number(autoHealPriorityHotkeyInput?.value ?? bot.heal.config.priorityHotbarSlot ?? 3)
        ));
        const manaHotbarSlot = Math.min(
          12,
          Math.max(1, Number(autoHealManaHotkeyInput?.value) || bot.heal.config.manaHotbarSlot || 1)
        );

        if (autoHealEnabledInput.checked) {
          bot.heal.start({
            minHpPercent, hpHotbarSlot,
            priorityHealEnabled, priorityHpPercent, priorityHotbarSlot,
            minManaPercent, manaEnabled, manaHotbarSlot
          });
        } else {
          bot.heal.stop();
        }

        refreshAutoHealStatus();
      });
    }

    if (autoAttackRuneHotkeyInput) {
      autoAttackRuneHotkeyInput.value = bot.attack?.config?.runeHotbarSlot
        ? String(bot.attack.config.runeHotbarSlot)
        : "";
      autoAttackRuneHotkeyInput.addEventListener("change", () => {
        const rawValue = Number(autoAttackRuneHotkeyInput.value);
        const runeHotbarSlot = Number.isFinite(rawValue) && rawValue >= 1 && rawValue <= 12
          ? Math.trunc(rawValue)
          : null;
        autoAttackRuneHotkeyInput.value = runeHotbarSlot ? String(runeHotbarSlot) : "";
        bot.attack.updateConfig({ runeHotbarSlot });
      });
    }

    if (autoAttackMeleeInput) {
      autoAttackMeleeInput.checked = bot.attack?.config?.meleeMode !== false;
      autoAttackMeleeInput.addEventListener("change", () => {
        bot.attack.updateConfig({ meleeMode: autoAttackMeleeInput.checked });
      });
    }

    const attackPriorityInput = panel.querySelector("#minibia-copilot-attack-priority-input");
    const attackPriorityAddButton = panel.querySelector("#minibia-copilot-attack-priority-add");
    const attackPriorityList = panel.querySelector("#minibia-copilot-attack-priority-list");

    function addPriorityFromInput() {
      const name = attackPriorityInput?.value?.trim() || "";
      if (!name) return;
      bot.attack?.addPriorityTarget?.(name);
      if (attackPriorityInput) attackPriorityInput.value = "";
      refreshAttackPriorityUI();
    }

    if (attackPriorityAddButton) {
      attackPriorityAddButton.addEventListener("click", addPriorityFromInput);
    }
    if (attackPriorityInput) {
      attackPriorityInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          addPriorityFromInput();
        }
      });
    }

    if (attackPriorityList) {
      attackPriorityList.addEventListener("click", (event) => {
        const upTarget = event.target.closest("[data-attack-priority-up]");
        if (upTarget) {
          bot.attack?.movePriorityTarget?.(upTarget.getAttribute("data-attack-priority-up"), -1);
          refreshAttackPriorityUI();
          return;
        }
        const downTarget = event.target.closest("[data-attack-priority-down]");
        if (downTarget) {
          bot.attack?.movePriorityTarget?.(downTarget.getAttribute("data-attack-priority-down"), 1);
          refreshAttackPriorityUI();
          return;
        }
        const removeTarget = event.target.closest("[data-attack-priority-remove]");
        if (removeTarget) {
          bot.attack?.removePriorityTarget?.(removeTarget.getAttribute("data-attack-priority-remove"));
          refreshAttackPriorityUI();
        }
      });
    }

    refreshAttackPriorityUI();

    if (autoAttackSafeDistanceInput) {
      autoAttackSafeDistanceInput.value = String(bot.attack?.config?.safeDistance ?? 4);
      autoAttackSafeDistanceInput.addEventListener("change", () => {
        const safeDistance = Math.max(1, Math.min(7, Number(autoAttackSafeDistanceInput.value) || 4));
        autoAttackSafeDistanceInput.value = String(safeDistance);
        bot.attack.updateConfig({ safeDistance });
      });
    }

    if (autoAttackKiteInput) {
      autoAttackKiteInput.checked = bot.attack?.config?.kitingEnabled !== false;
      autoAttackKiteInput.addEventListener("change", () => {
        bot.attack.updateConfig({ kitingEnabled: autoAttackKiteInput.checked });
      });
    }

    if (autoAttackEnabledInput) {
      autoAttackEnabledInput.checked = !!bot.attack?.status?.().running;
      autoAttackEnabledInput.addEventListener("change", () => {
        const runeHotbarSlot = (() => {
          const rawValue = Number(autoAttackRuneHotkeyInput?.value);
          if (Number.isFinite(rawValue) && rawValue >= 1 && rawValue <= 12) {
            return Math.trunc(rawValue);
          }
          return bot.attack.config.runeHotbarSlot ?? null;
        })();
        const meleeMode = !!autoAttackMeleeInput?.checked;

        if (autoAttackEnabledInput.checked) {
          bot.attack.start({ runeHotbarSlot, meleeMode });
        } else {
          bot.attack.stop();
        }

        refreshAutoAttackStatus();
      });
    }

    if (talkApiKeyInput) {
      talkApiKeyInput.value = bot.talk?.config?.apiKey || "";
      talkApiKeyInput.addEventListener("change", () => {
        bot.talk.updateConfig({ apiKey: talkApiKeyInput.value.trim() });
        refreshTalkStatus();
      });
    }

    if (talkPromptInput) {
      talkPromptInput.value = bot.talk?.config?.systemPrompt || "";
      talkPromptInput.addEventListener("change", () => {
        bot.talk.updateConfig({ systemPrompt: talkPromptInput.value.trim() });
      });
    }

    if (talkEnabledInput) {
      talkEnabledInput.checked = !!bot.talk?.status?.().running;
      talkEnabledInput.addEventListener("change", () => {
        if (talkEnabledInput.checked) {
          bot.talk.updateConfig({
            apiKey: talkApiKeyInput?.value?.trim() || "",
            systemPrompt: talkPromptInput?.value?.trim() || bot.talk.config.systemPrompt || "",
          });
          const started = bot.talk.start();
          if (!started) {
            talkEnabledInput.checked = false;
          }
        } else {
          bot.talk.stop();
        }

        refreshTalkStatus();
      });
    }

    if (panicUnknownInput) {
      panicUnknownInput.checked = !!bot.panic?.status?.().config?.unknownPlayerEnabled;
      panicUnknownInput.addEventListener("change", () => {
        bot.panic.updateConfig({ unknownPlayerEnabled: panicUnknownInput.checked });
        refreshPanicStatus();
      });
    }

    if (panicHealthInput) {
      panicHealthInput.checked = !!bot.panic?.status?.().config?.healthLossEnabled;
      panicHealthInput.addEventListener("change", () => {
        bot.panic.updateConfig({ healthLossEnabled: panicHealthInput.checked });
        refreshPanicStatus();
      });
    }

    if (panicReturnInput) {
      panicReturnInput.checked = !!bot.panic?.status?.().config?.returnToOriginEnabled;
      panicReturnInput.addEventListener("change", () => {
        bot.panic.updateConfig({ returnToOriginEnabled: panicReturnInput.checked });
        refreshPanicStatus();
      });
    }

    if (xrayRadarToggle) {
      xrayRadarToggle.addEventListener("change", () => {
        bot.xray?.setRadarEnabled?.(xrayRadarToggle.checked);
        refreshXrayStatus();
      });
    }
    if (xrayPlayerAlertsToggle) {
      xrayPlayerAlertsToggle.addEventListener("change", () => {
        bot.xray?.setPlayerAlertsEnabled?.(xrayPlayerAlertsToggle.checked);
        refreshXrayStatus();
      });
    }

    if (xrayOverlayButton) {
      xrayOverlayButton.addEventListener("click", () => {
        const enabled = !!bot.xray?.status?.().config?.overlayEnabled;
        bot.xray?.setOverlayEnabled?.(!enabled);
        refreshXrayStatus();
      });
    }

    if (xrayFloorSelect) {
      xrayFloorSelect.addEventListener("change", () => {
        const rawValue = xrayFloorSelect.value;
        bot.xray?.setSelectedFloor?.(rawValue === "all" ? null : Number(rawValue));
        refreshXrayStatus();
        refreshVisibleCreatures();
      });
    }

    panel.querySelector("#minibia-copilot-set-home")?.addEventListener("click", () => {
      bot.pz.setHomePzCurrentSpot();
      refreshHomeLabel();
    });

    panel.querySelectorAll(".mc-tab-button").forEach((button) => {
      button.addEventListener("click", () => activateTab(button.dataset.tab));
    });
    const initialTab = bot.storage.get(tabStorageKey, defaultTab) || defaultTab;
    activateTab(initialTab);
    refreshPlayerSnapshot();
    refreshStatusPillbar();

    refreshHomeLabel();
    refreshPanicStatus();
    refreshXrayStatus();
    renderGameMasterNames();
    renderTrustedNames();
    refreshRuneStatus();
    refreshAutoHealStatus();
    refreshAutoInvisibleStatus();
    refreshAutoMagicShieldStatus();
    refreshAutoAttackStatus();
    refreshAutoEatStatus();
    refreshCaveStatus();
    refreshEquipRingStatus();
    refreshTalkStatus();
    refreshMagicWallStatus();
    refreshHuntStatus();
    refreshTrackerStatus();
    refreshAlphaWatchStatus();
    refreshAntiBotStatus();
    refreshLootbagStatus();
    refreshVisibleCreatures();
    refreshCavePresetControls();
    refreshCaveClosestStatus();
    refreshCaveTransitionStatus();

    const visibleCreaturesTimerId = window.setInterval(refreshVisibleCreatures, 1000);
    bot.addCleanup(() => {
      window.clearInterval(visibleCreaturesTimerId);
    });

    const talkStatusTimerId = window.setInterval(refreshTalkStatus, 1000);
    bot.addCleanup(() => {
      window.clearInterval(talkStatusTimerId);
    });

    const caveStatusTimerId = window.setInterval(() => {
      refreshCaveStatus();
      refreshCavePresetControls();
      refreshCaveClosestStatus();
      refreshCaveTransitionStatus();
    }, 1000);
    bot.addCleanup(() => {
      window.clearInterval(caveStatusTimerId);
    });

    const magicWallStatusTimerId = window.setInterval(refreshMagicWallStatus, 1000);
    bot.addCleanup(() => {
      window.clearInterval(magicWallStatusTimerId);
    });

    const snapshotTimerId = window.setInterval(() => {
      refreshPlayerSnapshot();
      refreshStatusPillbar();
      refreshHuntStatus();
      refreshLootbagStatus();
      refreshAutoHealStatus();
      refreshRuneStatus();
      refreshAutoEatStatus();
      refreshXrayStatus();
    }, 1000);
    bot.addCleanup(() => {
      window.clearInterval(snapshotTimerId);
    });

    const trackerTimerId = window.setInterval(refreshTrackerStatus, 5000);
    bot.addCleanup(() => {
      window.clearInterval(trackerTimerId);
    });

    const antiBotStatusTimerId = window.setInterval(refreshAntiBotStatus,1000);
      bot.addCleanup(() => {
        window.clearInterval(antiBotStatusTimerId);
      });

    ensureTrackerToastContainer();
    const repositionToasts = () => {
      const host = document.getElementById("minibia-copilot-tracker-toasts");
      if (host) positionTrackerToastContainer(host);
    };
    window.addEventListener("resize", repositionToasts);
    const toastRepositionTimerId = window.setInterval(repositionToasts, 2000);
    bot.addCleanup(() => {
      window.removeEventListener("resize", repositionToasts);
      window.clearInterval(toastRepositionTimerId);
    });
  }

  bot.ui = {
    inject,
    destroy,
    refreshHomeLabel,
    refreshPanicStatus,
    refreshXrayStatus,
    refreshRuneStatus,
    refreshAutoHealStatus,
    refreshAutoInvisibleStatus,
    refreshAutoMagicShieldStatus,
    refreshAutoAttackStatus,
    refreshAutoEatStatus,
    refreshCaveStatus,
    refreshCavePresetControls,
    refreshEquipRingStatus,
    refreshTalkStatus,
    refreshMagicWallStatus,
    refreshHuntStatus,
    refreshTrackerStatus,
    refreshAlphaWatchStatus,
    refreshLootbagStatus,
    showTrackerNotification,
    refreshVisibleCreatures,
    refreshCaveClosestStatus,
    refreshCaveTransitionStatus,
    getSavedPanelPosition,
    getSavedPanelCollapsed,
    setPanelCollapsed: (collapsed) => {
      const panel = document.getElementById("minibia-copilot-panel");
      setPanelCollapsed(panel, collapsed);
    },
  };
};
(() => {
  const bundle = window.__minibiaCopilotBundle || window.__minibiaCopilotReloadBundle || {};

  function migrateLegacyStorage() {
    const legacyPrefix = "minibiaBot.";
    const newPrefix = "minibiaCopilot.";
    let migrated = 0;
    try {
      const keys = [];
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (key && key.startsWith(legacyPrefix)) keys.push(key);
      }
      keys.forEach((legacyKey) => {
        const newKey = newPrefix + legacyKey.slice(legacyPrefix.length);
        if (window.localStorage.getItem(newKey) != null) return;
        const value = window.localStorage.getItem(legacyKey);
        if (value != null) {
          window.localStorage.setItem(newKey, value);
          migrated += 1;
        }
      });
      if (migrated > 0) {
        console.log("[minibia-copilot] migrated " + migrated + " legacy settings from minibiaBot.* (originals kept)");
      }
    } catch (error) {
      console.error("[minibia-copilot] legacy storage migration failed", error);
    }
  }

  const persistedEnabledModules = [
    ["rune", "minibiaCopilot.rune.config"],
    ["heal", "minibiaCopilot.heal.config"],
    ["invisible", "minibiaCopilot.invisible.config"],
    ["magicShield", "minibiaCopilot.magicShield.config"],
    ["attack", "minibiaCopilot.attack.config"],
    ["cave", "minibiaCopilot.cave.config"],
    ["equipRing", "minibiaCopilot.equipRing.config"],
    ["equipAmulet", "minibiaCopilot.equipAmulet.config"],
    ["eat", "minibiaCopilot.eat.config"],
    ["talk", "minibiaCopilot.talk.config"],
    ["magicWall", "minibiaCopilot.magicWall.config"],
    ["hunt", "minibiaCopilot.hunt.config"],
    ["tracker", "minibiaCopilot.tracker.config"],
    ["alphaWatch", "minibiaCopilot.alphaWatch.config"],
    ["lootbag", "minibiaCopilot.lootbag.config"],
    ["antiBot", "minibiaCopilot.antiBot.config"], 
  ];

  function getPersistedEnabledSnapshot(bot) {
    const snapshot = {};
    const status = typeof bot?.status === "function" ? bot.status() : null;

    persistedEnabledModules.forEach(([moduleName]) => {
      const enabled = status?.[moduleName]?.config?.enabled;
      if (typeof enabled === "boolean") {
        snapshot[moduleName] = enabled;
      }
    });

    return snapshot;
  }

  function restorePersistedEnabledSnapshot(snapshot) {
    persistedEnabledModules.forEach(([moduleName, storageKey]) => {
      if (typeof snapshot?.[moduleName] !== "boolean") {
        return;
      }

      try {
        const rawValue = window.localStorage.getItem(storageKey);
        const config = rawValue ? JSON.parse(rawValue) : {};
        config.enabled = snapshot[moduleName];
        window.localStorage.setItem(storageKey, JSON.stringify(config));
      } catch (error) {
        console.error("[minibia-copilot] failed to restore persisted enabled state", {
          module: moduleName,
          error,
        });
      }
    });
  }

  function boot(currentBundle = bundle) {
    const previousEnabledSnapshot = getPersistedEnabledSnapshot(
      window.minibiaCopilot || window.minibiaBot
    );

    if (window.minibiaCopilot?.destroy) {
      window.minibiaCopilot.destroy();
    }
    if (window.minibiaBot && window.minibiaBot !== window.minibiaCopilot && window.minibiaBot.destroy) {
      try { window.minibiaBot.destroy(); } catch (error) {}
    }

    restorePersistedEnabledSnapshot(previousEnabledSnapshot);

    const bot = currentBundle.createBot();
if (typeof currentBundle.installRuntimeInspectorModule === "function") {
  currentBundle.installRuntimeInspectorModule(bot);
}
if (typeof currentBundle.installRuntimeAdapterModule === "function") {
  currentBundle.installRuntimeAdapterModule(bot);
}

    currentBundle.installPzModule(bot);
    currentBundle.installXrayModule(bot);
    currentBundle.installPanicModule(bot);
    currentBundle.installRuneModule(bot);
    currentBundle.installHealModule(bot);
/**
 * Auto Heal + Runtime Adapter
 * Evaluación de curación mediante datos del DOM.
 * No ejecuta habilidades ni accede a GameClient.
 */
bot.heal.evaluateDom = function evaluateDom() {
  const adapter = bot.runtimeAdapter;

  if (!adapter || typeof adapter.getStats !== "function") {
    return {
      available: false,
      reason: "Runtime Adapter no disponible",
      shouldHeal: null
    };
  }

  const stats = adapter.getStats();

  if (!stats) {
    return {
      available: false,
      reason: "Personaje no encontrado en el DOM",
      shouldHeal: null
    };
  }

  let config = {};

  try {
    config = bot.heal.status()?.config || {};
  } catch (error) {
    console.warn("[Heal DOM] Error de configuración:", error);
  }

  const minHp = Number.isFinite(config.minHp)
    ? config.minHp
    : null;

  const hpValid =
    Number.isFinite(stats.health) &&
    Number.isFinite(stats.maxHealth) &&
    stats.maxHealth > 0 &&
    stats.health >= 0 &&
    stats.health <= stats.maxHealth;

  const manaPercentValid =
    Number.isFinite(stats.manaPercent) &&
    stats.manaPercent >= 0 &&
    stats.manaPercent <= 100;

  const shouldHeal = hpValid && minHp !== null
    ? stats.health <= minHp &&
      stats.health < stats.maxHealth
    : null;

  return {
    available: hpValid,
    name: stats.name,
    health: hpValid ? stats.health : null,
    maxHealth: hpValid ? stats.maxHealth : null,
    healthPercent: hpValid ? stats.healthPercent : null,
    manaPercent: manaPercentValid
      ? stats.manaPercent
      : null,
    minHp,
    shouldHeal,
    manaRefillRequired: null,
    actionExecuted: false,
    source: "runtime-adapter"
  };
};

/**
 * Monitor periódico de Auto Heal mediante Runtime Adapter.
 * Solo evalúa y registra cambios; no ejecuta curaciones.
 */
if (bot.heal && typeof bot.heal.evaluateDom === "function") {
  const monitorState = {
    timer: null,
    lastResult: null,
    lastDecision: null,
    lastError: null
  };

  function checkHeal() {
    let result;

    try {
      result = bot.heal.evaluateDom();
      monitorState.lastError = null;
    } catch (error) {
      monitorState.lastError = String(error);
      result = null;
    }

    monitorState.lastResult = result;

    const decision =
      result?.available === true &&
      typeof result.shouldHeal === "boolean"
        ? result.shouldHeal
        : null;

    if (decision !== monitorState.lastDecision) {
      monitorState.lastDecision = decision;

      if (decision === true) {
        console.warn(
          "[Auto Heal] Curación necesaria:",
          result.health,
          "/",
          result.maxHealth,
          "HP"
        );
      } else if (decision === false) {
        console.info(
          "[Auto Heal] HP fuera del umbral de curación:",
          result.health,
          "/",
          result.maxHealth
        );
      }
    }

    return result;
  }

  const domMonitor = {
    start() {
      if (monitorState.timer !== null) return false;

      checkHeal();

      monitorState.timer = setInterval(
        checkHeal,
        300
      );

      return true;
    },

    stop() {
      if (monitorState.timer === null) return false;

      clearInterval(monitorState.timer);
      monitorState.timer = null;
      return true;
    },

    check: checkHeal,

    status() {
      return {
        running: monitorState.timer !== null,
        lastResult: monitorState.lastResult,
        lastDecision: monitorState.lastDecision,
        lastError: monitorState.lastError,
        actionExecuted: false
      };
    }
  };

  bot.heal.domMonitor = domMonitor;

  if (typeof bot.addCleanup === "function") {
    bot.addCleanup(() => domMonitor.stop());
  }
}


    currentBundle.installAutoInvisibleModule(bot);
    currentBundle.installAutoMagicShieldModule(bot);
    currentBundle.installAutoAttackModule(bot);
    currentBundle.installCaveModule(bot);
    currentBundle.installEquipRingModule(bot);
    currentBundle.installEquipAmuletModule(bot);
    currentBundle.installAutoEatModule(bot);
    currentBundle.installTalkModule(bot);
    currentBundle.installMagicWallModule(bot);
    currentBundle.installHuntModule(bot);
    currentBundle.installTrackerModule(bot);
    currentBundle.installAlphaWatchModule(bot);
    currentBundle.installFightEstimatorModule(bot);
    currentBundle.installLootbagModule(bot);
	  currentBundle.installAntiBotModule(bot);
    currentBundle.installPanel(bot);

    bot.ui.inject();

    bot.start = (...args) => bot.rune.start(...args);
    bot.stop = (...args) => bot.rune.stop(...args);
    bot.reload = () => window.minibiaCopilotReload?.();

    bot.__pauseSnapshot = null;
    const PAUSEABLE_MODULES = [
      "rune", "heal", "attack", "eat", "invisible", "magicShield",
      "equipRing", "equipAmulet", "talk", "lootbag",
      "panic", "hunt", "magicWall", "alphaWatch", "tracker",
    ];

    bot.pauseAll = function pauseAll() {
      if (bot.__pauseSnapshot) return false;
      const snapshot = {};
      PAUSEABLE_MODULES.forEach((name) => {
        const mod = bot[name];
        if (!mod || typeof mod.stop !== "function") return;
        const wasRunning = !!mod.status?.().running;
        snapshot[name] = wasRunning;
        if (wasRunning) {
          try { mod.stop({ persistEnabled: false }); } catch (error) {}
        }
      });
      if (bot.cave?.pause && bot.cave?.isPaused) {
        snapshot.cave = !bot.cave.isPaused();
        if (snapshot.cave) {
          try { bot.cave.pause(); } catch (error) {}
        }
      }
      bot.__pauseSnapshot = snapshot;
      bot.log("everything paused", snapshot);
      return true;
    };

    bot.resumeAll = function resumeAll() {
      if (!bot.__pauseSnapshot) return false;
      const snapshot = bot.__pauseSnapshot;
      PAUSEABLE_MODULES.forEach((name) => {
        if (!snapshot[name]) return;
        const mod = bot[name];
        if (mod && typeof mod.start === "function") {
          try { mod.start(); } catch (error) {}
        }
      });
      if (snapshot.cave && bot.cave?.resume) {
        try { bot.cave.resume(); } catch (error) {}
      }
      bot.__pauseSnapshot = null;
      bot.log("everything resumed");
      return true;
    };

    bot.toggleAllPaused = function toggleAllPaused() {
      if (bot.__pauseSnapshot) {
        bot.resumeAll();
        return false;
      }
      bot.pauseAll();
      return true;
    };

    bot.isAllPaused = function isAllPaused() {
      return !!bot.__pauseSnapshot;
    };

    bot.status = () => ({
      version: bot.version,
      pz: {
        home: bot.pz.getHomePz(),
      },
      xray: bot.xray.status(),
      panic: bot.panic.status(),
      rune: bot.rune.status(),
      heal: bot.heal.status(),
      invisible: bot.invisible.status(),
      magicShield: bot.magicShield.status(),
      attack: bot.attack.status(),
      cave: bot.cave.status(),
      equipRing: bot.equipRing.status(),
      equipAmulet: bot.equipAmulet.status(),
      eat: bot.eat.status(),
      talk: bot.talk.status(),
      magicWall: bot.magicWall.status(),
      hunt: bot.hunt.status(),
      tracker: bot.tracker.status(),
      alphaWatch: bot.alphaWatch.status(),
      fightEstimator: bot.fightEstimator.status(),
      lootbag: bot.lootbag.status(),
	    antiBot: bot.antiBot.status(),
    });

    window.minibiaCopilot = bot;
    window.minibiaBot = bot;
    window.pzBot = bot.pz;

    console.log("[minibia-copilot] ready", {
      version: bot.version,
      modules: ["pz", "xray", "panic", "rune", "heal", "invisible", "magicShield", "attack", "cave", "equipRing", "equipAmulet", "eat", "talk", "magicWall", "hunt", "tracker", "alphaWatch", "ui"],
    });
    console.log("minibiaCopilot.reload()");
    console.log("minibiaCopilot.xray.status()");
    console.log("minibiaCopilot.panic.status()");
    console.log("minibiaCopilot.pz.goToNearestPz()");
    console.log("minibiaCopilot.pz.setHomePzCurrentSpot()");
    console.log("minibiaCopilot.pz.goToHomePz()");
    console.log("minibiaCopilot.rune.start()");
    console.log("minibiaCopilot.rune.stop()");
    console.log("minibiaCopilot.heal.start()");
    console.log("minibiaCopilot.heal.stop()");
    console.log("minibiaCopilot.invisible.start()");
    console.log("minibiaCopilot.invisible.stop()");
    console.log("minibiaCopilot.magicShield.start()");
    console.log("minibiaCopilot.magicShield.stop()");
    console.log("minibiaCopilot.attack.start()");
    console.log("minibiaCopilot.attack.stop()");
    console.log("minibiaCopilot.cave.addWaypointCurrentSpot()");
    console.log("minibiaCopilot.cave.start()");
    console.log("minibiaCopilot.cave.stop()");
    console.log("minibiaCopilot.equipRing.start()");
    console.log("minibiaCopilot.equipRing.stop()");
    console.log("minibiaCopilot.eat.start()");
    console.log("minibiaCopilot.eat.stop()");
    console.log("minibiaCopilot.talk.updateConfig({ apiKey: \"...\" })");
    console.log("minibiaCopilot.talk.start()");
    console.log("minibiaCopilot.talk.stop()");
    console.log("minibiaCopilot.magicWall.start()");
    console.log("minibiaCopilot.magicWall.stop()");
    console.log("minibiaCopilot.cave.addRopeWaypointCurrentSpot()");
    console.log("minibiaCopilot.cave.addLadderWaypointCurrentSpot()");
    console.log("minibiaCopilot.cave.addShovelWaypointCurrentSpot()");
    console.log("minibiaCopilot.cave.addUseWaypointCurrentSpot()");
    return bot;
  }

  window.__minibiaCopilotReloadBundle = bundle;
  window.minibiaCopilotReload = () => boot(window.__minibiaCopilotReloadBundle || bundle);
  window.minibiaBotReload = window.minibiaCopilotReload;
  delete window.__minibiaCopilotBundle;
  migrateLegacyStorage();
  boot(bundle);
})();
