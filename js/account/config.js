// Public build configuration only. Never put a provider or management secret here.
export const config = Object.freeze({
  app: 'language',
  redirectUri: 'com.ammarmahdi.lisan.sync://auth/callback',
  scopeNote: 'Transfer course progress, saved entries, notes, XP, badges and My words. Settings, personal texts and voice edits stay here. Merge before uploading combined progress.',
  issuer: '',
  clientId: '',
  audience: '',
  api: '',
});
