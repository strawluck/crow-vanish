// Plain-language status, shared by the popup and the studio.
export function describeStatus(s) {
  if (!s) return ['off', 'No camera in this tab yet. Join a call and turn it on.'];
  if (s.error) return ['busy', `Something went wrong: ${s.error}`];
  if (!s.ready) return ['busy', 'Getting ready…'];
  return {
    present: ['ok', 'Ready. Hold up the hand sign to vanish.'],
    leaving: ['gone', 'Scattering into crows…'],
    gone: ['gone', 'Gone. Hold up the sign again to return.'],
    returning: ['busy', 'The crows are bringing you back…'],
  }[s.state];
}
