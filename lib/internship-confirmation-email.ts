export type InternshipConfirmationEmailData = {
  fullName: string
  referenceId: string
}

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

export function internshipConfirmationSubject() {
  return 'Your Brandnest two-month internship application has been received'
}

export function internshipConfirmationHtml(data: InternshipConfirmationEmailData) {
  const firstName = escapeHtml(data.fullName.split(' ')[0] || 'there')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Application received</title>
    <style type="text/css">
      @media only screen and (max-width: 480px) {
        .email-shell { padding: 18px 8px !important; }
        .email-card { border-radius: 12px !important; }
        .email-header { padding: 28px 16px 12px !important; }
        .email-logo { width: 64px !important; height: 64px !important; }
        .email-content { padding: 8px 16px 18px !important; }
        .email-title { font-size: 24px !important; }
        .email-copy { font-size: 15px !important; line-height: 1.8 !important; }
        .email-reference { padding: 10px 12px !important; font-size: 12px !important; }
        .email-disclaimer { padding: 12px 14px !important; line-height: 1.6 !important; }
        .email-footer { padding: 18px 16px 22px !important; }
      }
    </style>
  </head>
  <body class="email-shell" style="margin:0;padding:32px 16px;background-color:#f7f3ec;font-family:Arial,Helvetica,sans-serif;color:#262626;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-card" style="width:100%;max-width:600px;margin:0 auto;border:1px solid #e8dfd5;border-radius:16px;background-color:#ffffff;">
      <tr>
        <td class="email-header" align="center" style="padding:36px 28px 18px;">
          <img class="email-logo" src="cid:brandnest-logo" width="72" height="72" alt="Brandnest logo" style="display:block;width:72px;height:72px;border-radius:50%;border:2px solid #991b1b;">
          <p style="margin:18px 0 0;color:#991b1b;font-size:12px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;">Brandnest Internship</p>
        </td>
      </tr>
      <tr>
        <td class="email-content" style="padding:10px 32px 24px;text-align:center;">
          <p style="margin:0 0 10px;color:#991b1b;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">Application received</p>
          <h1 class="email-title" style="margin:0;color:#262626;font-size:28px;line-height:1.25;">Thank you, ${firstName}.</h1>
          <p class="email-copy" style="margin:16px 0 0;color:#5f5955;font-size:16px;line-height:1.7;">We have saved your application for our two-month internship program.</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:14px;border:1px solid #eadbd5;border-radius:12px;background-color:#fdfaf7;">
            <tr>
              <td class="email-reference" style="padding:10px 14px;color:#991b1b;font-size:13px;font-weight:bold;text-align:center;">
                <span style="display:block;color:#746c67;font-size:10px;letter-spacing:1px;text-transform:uppercase;">Reference ID</span>
                <span style="display:block;margin-top:4px;white-space:nowrap;">${escapeHtml(data.referenceId)}</span>
              </td>
            </tr>
          </table>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:14px;border:1px solid #eee7df;border-radius:12px;background-color:#fffdfb;">
            <tr>
              <td class="email-disclaimer" style="padding:14px 18px;color:#6b625d;font-size:13px;line-height:1.65;text-align:left;">
                <p style="margin:0 0 7px;">Program fee: ₹1,200 total.</p>
                <p style="margin:0 0 7px;">This email is only a submission receipt, not payment confirmation or a job offer.</p>
                <p style="margin:0;">High performers may be considered for a full-time opportunity.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td class="email-footer" align="center" style="padding:22px 28px 28px;border-top:1px solid #eee7df;">
          <p style="margin:0;color:#991b1b;font-size:13px;font-weight:bold;">A partnership firm.</p>
          <p style="margin:10px 0 0;color:#746c67;font-size:11px;line-height:1.7;">Dev Dharrshan · CEO | Ranjani · CCO | Priyanka · CAO</p>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

export function internshipConfirmationText(data: InternshipConfirmationEmailData) {
  return [
    `Hi ${data.fullName.split(' ')[0] || 'there'},`,
    '',
    'We have saved your application for our two-month Brandnest internship program.',
    `Reference ID: ${data.referenceId}`,
    '',
    'Program fee: ₹1,200 total.',
    'This email is only a submission receipt, not payment confirmation or a job offer.',
    'High performers may be considered for a full-time opportunity.',
    '',
    'Dev Dharrshan · CEO | Ranjani · CCO | Priyanka · CAO',
  ].join('\n')
}
