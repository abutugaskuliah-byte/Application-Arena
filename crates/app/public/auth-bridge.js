/**
 * Jembatan Firebase Auth minimal untuk Rimbun (WASM).
 * Hanya memanggil SDK resmi Firebase & mengembalikan ID token ke Rust.
 * Tidak ada logika aplikasi di sini — lihat crates/app/src (Leptos).
 */
(function () {
  const api = {
    _app: null,
    _recaptcha: null,

    /** config = {apiKey, authDomain, appId, messagingSenderId, projectId} */
    init(config) {
      if (this._app || !window.firebase) return;
      this._app = firebase.initializeApp(config);
    },

    ready() {
      return !!window.firebase;
    },

    async signUpEmail(email, password) {
      const cred = await this._app
        .auth()
        .createUserWithEmailAndPassword(email, password);
      return await cred.user.getIdToken();
    },

    async signInEmail(email, password) {
      const cred = await this._app
        .auth()
        .signInWithEmailAndPassword(email, password);
      return await cred.user.getIdToken();
    },

    async signInGoogle() {
      const provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const cred = await this._app.auth().signInWithPopup(provider);
      return await cred.user.getIdToken();
    },

    async signOut() {
      try {
        await this._app.auth().signOut();
      } catch (_) {}
    },

    /** Mulai verifikasi HP — butuh <div id="recaptcha-container"></div> di DOM. */
    async startPhone(phone) {
      const auth = this._app.auth();
      if (!this._recaptcha) {
        const el = document.getElementById("recaptcha-container");
        if (!el) throw new Error("recaptcha-container tidak ada");
        this._recaptcha = new firebase.auth.RecaptchaVerifier(el, {
          size: "normal",
        });
      }
      const result = await auth.signInWithPhoneNumber(phone, this._recaptcha);
      return { verificationId: result.verificationId };
    },

    async confirmPhone(verificationId, code) {
      const credential = firebase.auth.PhoneAuthProvider.credential(
        verificationId,
        code
      );
      const cred = await this._app.auth().signInWithCredential(credential);
      return await cred.user.getIdToken();
    },

    /** Token segar (untuk refresh sesi). */
    async currentToken() {
      const user = this._app.auth().currentUser;
      return user ? await user.getIdToken(true) : null;
    },
  };

  window.RimbunAuth = api;
})();
