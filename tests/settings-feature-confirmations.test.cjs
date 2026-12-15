const assert = require('node:assert/strict');
const { test } = require('node:test');
const { installReactRuntime, mount } = require('./support/settings/server-view.cjs');
installReactRuntime();
const React = require('react');
const { requireSrc } = require('./support/settings/load-ts.cjs');
const Features = requireSrc('components/SettingsPage/components/SettingsPendingFeatures/index.ts').default;
const Revoke = requireSrc('components/SettingsPage/components/SessionsSection/components/SessionRevokeDialog/index.ts').default;

function panel(t, tab, port = {}, extra = {}) {
  const view = mount(React.createElement(Features, { tab, port, isAdmin: true, ...extra }));
  t.after(() => view.unmount());
  return view;
}
// MAIR-608: the lib fields are composed components, so controls resolve by their `name`, never by render order.
const control = (view, tag, name) => view.hostElements((props, text, type) => type === tag && props.name === name && typeof props.onChange === 'function')[0];
async function change(view, tag, name, value, more = {}) {
  const host = control(view, tag, name);
  assert.ok(host, `${tag} ${name} exists`);
  await view.act(() => host.props.onChange({ target: { value, ...more } }));
}
// MAIR-608: the submit buttons are lib presets (no static text on the form), so each form carries a stable data-form name.
const formNames = { 'Enregistrer les informations professionnelles': 'professional', 'Enregistrer (mot de passe)': 'password', 'Appliquer la politique': 'instance-updates' };
const submit = (view, text) => view.fire((props, ownText, tag) => tag === 'form' && (ownText.includes(text) || props['data-form'] === formNames[text]), 'onSubmit');
const preferences = { messages: true, projects: true, calendar: true, theme: 'system', fontFamily: 'system', fontSize: 17, density: 'normal', homePage: 'dashboard', autoOpenNotifications: false };

test('preference writes retain drafts after refusal and accept only a complete confirmation', async t => {
  const calls = []; let reply = { messages: false };
  const view = panel(t, 'notifications', { savePreferences: async patch => { calls.push(patch); return reply; } });
  await change(view, 'input', 'messages', '', { checked: false });
  await view.click('Enregistrer les préférences');
  assert.match(view.text(), /n’ont pas été confirmées/);
  assert.equal(control(view, 'input', 'messages').props.checked, false);
  reply = { ...preferences, messages: false };
  await view.click('Enregistrer les préférences');
  assert.deepEqual(calls, [{ messages: false }, { messages: false }]);
  assert.match(view.text(), /Préférences enregistrées/);
  assert.equal(view.hostElements('Enregistrer les préférences').find(x => x.type === 'button').props.disabled, true);
});

test('password submission validates confirmation and clears secrets only after a resolved write', async t => {
  const calls = []; let reject = true;
  const view = panel(t, 'security', { changePassword: async (...args) => { calls.push(args); if (reject) throw new Error('Refus de confirmation'); } });
  for (const [name, value] of [['current', 'ancien-2026'], ['next', 'nouveau-2026'], ['confirmation', 'incorrect-2026']]) await change(view, 'input', name, value);
  await submit(view, 'Enregistrer (mot de passe)');
  assert.match(view.text(), /ne correspondent pas/);
  assert.equal(calls.length, 0);
  await change(view, 'input', 'confirmation', 'nouveau-2026');
  await submit(view, 'Enregistrer (mot de passe)');
  assert.match(view.text(), /Refus de confirmation/);
  assert.equal(control(view, 'input', 'current').props.value, 'ancien-2026');
  reject = false;
  await submit(view, 'Enregistrer (mot de passe)');
  assert.deepEqual(calls, [['ancien-2026', 'nouveau-2026'], ['ancien-2026', 'nouveau-2026']]);
  assert.match(view.text(), /Mot de passe modifié/);
  assert.ok(['current', 'next', 'confirmation'].every(name => control(view, 'input', name).props.value === ''));
});

test('session revocation requires explicit confirmation and keeps refusal visible without notifying removal', async t => {
  const calls = []; const removed = [];
  // MAIR-607: the SessionList row action opens this dialog; nothing is sent before the confirmation.
  const view = mount(React.createElement(Revoke, { session: { id: 'received-session', device_info: 'Firefox' }, port: { revokeSession: async id => { calls.push(id); throw new Error('Session refusée'); } }, onRevoked: id => removed.push(id), onClose: () => {} }));
  t.after(() => view.unmount());
  assert.match(view.text(), /Déconnecter cette session \?/);
  assert.deepEqual(calls, []);
  await view.click('Confirmer la déconnexion');
  assert.match(view.text(), /Session refusée/);
  assert.deepEqual(calls, ['received-session']);
  assert.deepEqual(removed, []);
});
