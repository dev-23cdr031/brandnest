export type ApplicationEmailData = {
  fullName: string
  position: string
  jobType: string
  workLocation: string
  experienceLevel: string
  referenceId: string
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const row = (label: string, value: string) =>
  value
    ? `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #352424;color:#a89a9a;font-size:13px;width:38%;vertical-align:top;">${label}</td>
        <td style="padding:10px 0;border-bottom:1px solid #352424;color:#ffffff;font-size:14px;font-weight:bold;line-height:1.5;vertical-align:top;">${escapeHtml(value)}</td>
      </tr>`
    : ''

const step = (num: string, title: string, text: string, last = false) => `<tr>
  <td width="44" valign="top" style="padding:0 0 ${last ? '0' : '18px'};">
    <div style="width:32px;height:32px;line-height:32px;border-radius:50%;background-color:#dc2626;color:#ffffff;font-size:14px;font-weight:bold;text-align:center;">${num}</div>
  </td>
  <td valign="top" style="padding:0 0 ${last ? '0' : '18px'};">
    <p style="margin:0;color:#ffffff;font-size:15px;font-weight:bold;">${title}</p>
    <p style="margin:3px 0 0;color:#b9aaaa;font-size:13px;line-height:1.6;">${text}</p>
  </td>
</tr>`

export function applicationConfirmationSubject(position: string) {
  return position
    ? `Application received: ${position} at Brandnest`
    : 'Your Brandnest application has been received'
}

export function applicationConfirmationHtml(app: ApplicationEmailData, siteUrl: string) {
  const firstName = escapeHtml(app.fullName.split(' ')[0] || 'there')
  const role = app.position ? escapeHtml(app.position) : 'a role at Brandnest'

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Your Brandnest application has been received</title>
  </head>
  <body style="margin:0;padding:0;background-color:#080808;font-family:Arial,Helvetica,sans-serif;color:#f8fafc;">
    <div style="display:none;font-size:1px;color:#080808;line-height:1px;max-height:0;overflow:hidden;">Thanks for applying. Here is what happens next.</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#080808;">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;border:1px solid #3c2020;border-radius:20px;background-color:#151010;">
            <tr>
              <td style="height:6px;background-color:#dc2626;background-image:linear-gradient(90deg,#dc2626,#f59e0b);border-radius:20px 20px 0 0;font-size:0;line-height:0;">&nbsp;</td>
            </tr>
            <tr>
              <td align="center" style="padding:36px 28px 12px;">
                <img src="${siteUrl}/brandnest-logo.png" width="72" height="72" alt="Brandnest logo" style="display:block;width:72px;height:72px;border-radius:50%;border:2px solid #7f1d1d;">
                <p style="margin:18px 0 0;color:#fca5a5;font-size:12px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;">Brandnest Careers</p>
              </td>
            </tr>
            <tr>
              <td style="padding:10px 32px 8px;">
                <p style="margin:0 0 12px;color:#fbbf24;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;text-align:center;">Application received</p>
                <h1 style="margin:0;color:#ffffff;font-size:28px;line-height:1.25;text-align:center;">You are on our radar, ${firstName}!</h1>
                <p style="margin:16px 0 24px;color:#d4caca;font-size:16px;line-height:1.7;text-align:center;">Thank you for applying for <strong style="color:#ffffff;">${role}</strong>. Our team reads every application personally, and we are excited to learn more about you.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 8px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #7f1d1d;border-radius:14px;background-color:#1d0f0f;">
                  <tr>
                    <td style="padding:8px 20px 10px;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                        ${row('Reference', app.referenceId)}
                        ${row('Role', app.position)}
                        ${row('Job type', app.jobType)}
                        ${row('Work mode', app.workLocation)}
                        ${row('Experience', app.experienceLevel)}
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px 4px;">
                <p style="margin:0 0 18px;color:#fca5a5;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">What happens next</p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  ${step('1', 'Application review', 'Our team goes through your profile and skills.')}
                  ${step('2', 'Task round', 'Shortlisted candidates get a small practical task.')}
                  ${step('3', 'Interview', 'A friendly conversation with the Brandnest team.')}
                  ${step('4', 'Offer', 'We share the outcome and welcome you aboard.', true)}
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:28px 32px 28px;">
                <a href="${siteUrl}/careers" style="display:inline-block;padding:13px 28px;border-radius:999px;background-color:#f59e0b;color:#1a0a0a;font-size:14px;font-weight:bold;text-decoration:none;">Explore more openings</a>
                <p style="margin:20px 0 0;color:#b9aaaa;font-size:13px;line-height:1.7;">Keep your reference handy. Questions? Simply reply to this email.</p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:22px 28px 28px;border-top:1px solid #352424;">
                <p style="margin:0;color:#fca5a5;font-size:13px;font-weight:bold;">A partnership firm.</p>
                <p style="margin:10px 0 0;color:#8f8080;font-size:11px;line-height:1.7;">
                  <strong style="color:#b9aaaa;">Dev Dharrshan</strong> &middot; CEO &nbsp;|&nbsp;
                  <strong style="color:#b9aaaa;">Ranjani</strong> &middot; CCO &nbsp;|&nbsp;
                  <strong style="color:#b9aaaa;">Ridhesha</strong> &middot; CMO
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

export function applicationConfirmationText(app: ApplicationEmailData) {
  return [
    `Hi ${app.fullName.split(' ')[0] || 'there'},`,
    '',
    `Thank you for applying${app.position ? ` for ${app.position}` : ''} at Brandnest.`,
    `Reference: ${app.referenceId}`,
    '',
    'Next: application review, task round, interview, offer.',
    '',
    'Brandnest - Dev Dharrshan (CEO), Ranjani (CCO), Ridhesha (CMO)',
  ].join('\n')
}
