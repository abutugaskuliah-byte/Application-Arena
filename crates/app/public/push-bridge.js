/**
 * Jembatan Web Push Rimbun — mendaftarkan langganan push ke service worker
 * dan mengembalikan objek langganan (endpoint + keys) untuk dikirim ke backend.
 * Hanya teknis PWA — tanpa logika aplikasi.
 */
(function () {
  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  window.RimbunPush = {
    /** Aktifkan & langganan push. vapidPublicKey dari /api/config. */
    async subscribe(vapidPublicKey, deviceName) {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error("Push tidak didukung peramban ini");
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      const json = sub.toJSON();
      return {
        device_name: deviceName || navigator.userAgent.slice(0, 60),
        push_endpoint: json.endpoint,
        push_keys: json.keys,
      };
    },

    async unsubscribe() {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return false;
      const sub = await reg.pushManager.getSubscription();
      if (!sub) return false;
      await sub.unsubscribe();
      return true;
    },
  };
})();
