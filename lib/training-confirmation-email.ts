export type TrainingConfirmationEmailData = {
  fullName: string
  referenceId: string
  trainingFocus: string
  attendanceMode: string
  preferredCity: string
}

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const detailRow = (label: string, value: string) => `
  <tr>
    <td style="padding:10px 0;border-bottom:1px solid #352424;color:#a89a9a;font-size:13px;width:38%;vertical-align:top;">${escapeHtml(label)}</td>
    <td style="padding:10px 0;border-bottom:1px solid #352424;color:#ffffff;font-size:14px;font-weight:bold;line-height:1.5;vertical-align:top;">${escapeHtml(value)}</td>
  </tr>`

export function trainingConfirmationSubject() {
  return 'Your 14-day in-plant training application has been received'
}

export function trainingConfirmationHtml(data: TrainingConfirmationEmailData, siteUrl: string) {
  const firstName = escapeHtml(data.fullName.split(' ')[0] || 'there')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Training application received</title>
  </head>
  <body style="margin:0;padding:0;background-color:#080808;font-family:Arial,Helvetica,sans-serif;color:#f8fafc;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#080808;">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;border:1px solid #3c2020;border-radius:20px;background-color:#151010;">
            <tr>
              <td align="center" style="padding:38px 28px 16px;">
                <img src="${escapeHtml(siteUrl)}/brandnest-logo.png" width="72" height="72" alt="Brandnest logo" style="display:block;width:72px;height:72px;border-radius:50%;border:2px solid #7f1d1d;">
                <p style="margin:18px 0 0;color:#fca5a5;font-size:12px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;">Brandnest Training</p>
              </td>
            </tr>
            <tr>
              <td style="padding:10px 32px 8px;">
                <p style="margin:0 0 12px;color:#f87171;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;text-align:center;">Application received</p>
                <h1 style="margin:0;color:#ffffff;font-size:28px;line-height:1.25;text-align:center;">Thank you, ${firstName}.</h1>
                <p style="margin:16px 0 24px;color:#d4caca;font-size:16px;line-height:1.7;text-align:center;">We have saved your application for the <strong style="color:#ffffff;">14-day in-plant training</strong>. This is an application receipt, not payment confirmation or a guaranteed seat.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 8px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #7f1d1d;border-radius:14px;background-color:#1d0f0f;">
                  <tr><td style="padding:8px 20px 10px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      ${detailRow('Reference ID', data.referenceId)}
                      ${detailRow('Training focus', data.trainingFocus)}
                      ${detailRow('Attendance mode', data.attendanceMode)}
                      ${detailRow('Preferred city', data.preferredCity || 'Not specified')}
                      ${detailRow('Format', '14 days')}
                      ${detailRow('Fee', '₹350')}
                    </table>
                  </td></tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:24px 32px 28px;">
                <p style="margin:0;color:#b9aaaa;font-size:13px;line-height:1.7;">Any payment or logistics follow-up will be separate. Keep your reference ID for future communication.</p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:22px 28px 28px;border-top:1px solid #352424;">
                <p style="margin:0;color:#fca5a5;font-size:13px;font-weight:bold;">A partnership firm.</p>
                <p style="margin:10px 0 0;color:#8f8080;font-size:11px;line-height:1.7;">Dev Dharrshan · CEO | Ranjani · CCO | Priyanka · CAO</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

export function trainingConfirmationText(data: TrainingConfirmationEmailData) {
  return [
    `Hi ${data.fullName.split(' ')[0] || 'there'},`,
    '',
    'We have saved your application for the 14-day in-plant training.',
    `Reference ID: ${data.referenceId}`,
    `Training focus: ${data.trainingFocus}`,
    `Attendance mode: ${data.attendanceMode}`,
    `Preferred city: ${data.preferredCity || 'Not specified'}`,
    'Format: 14 days',
    'Fee: ₹350',
    '',
    'This is an application receipt, not payment confirmation or a guaranteed seat.',
    'Any payment or logistics follow-up will be separate.',
    '',
    'Dev Dharrshan · CEO | Ranjani · CCO | Priyanka · CAO',
  ].join('\n')
}
