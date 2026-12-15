export const brandnestLogoUrl = 'https://brandnest.in/corporate-mail-logo.png'

const corporateFooter = `Brandnest - A partnership firm
Dev Dharrshan (CEO) | Ranjani (CCO) | Manju Sri (CFO)
info@brandnest.in`

export function brandnestHtmlForBody(body: string) {
  if (body.includes(brandnestLogoUrl) && ['Dev Dharrshan', 'Ranjani', 'Manju Sri'].every(name => body.includes(name))) {
    return body
  }
  return `<table role="presentation" width="100%" style="background-color:#f2eded;font-family:Arial,Helvetica,sans-serif;">
  <tr><td align="center" style="padding:36px 16px;">
    <table role="presentation" width="100%" style="max-width:600px;background-color:#ffffff;border:1px solid #e7dada;">
      <tr><td align="center" style="background-color:#180c0e;padding:30px 24px 26px;">
        <img src="${brandnestLogoUrl}" alt="Brandnest logo" width="112" height="105" style="width:112px;height:105px;">
        <p style="color:#ffffff;font-size:22px;font-weight:bold;margin:12px 0 0;">BRANDNEST</p>
        <p style="color:#fca5a5;font-size:12px;font-weight:bold;margin:8px 0 0;">OFFICIAL COMMUNICATION</p>
      </td></tr>
      <tr><td style="background-color:#b91c1c;height:5px;"></td></tr>
      <tr><td style="padding:38px 32px;color:#292222;font-size:15px;line-height:1.8;">
        <p style="color:#991b1b;font-size:12px;font-weight:bold;margin:0 0 16px;">A NOTE FROM BRANDNEST</p>
        ${body}
      </td></tr>
      <tr><td align="center" style="background-color:#180c0e;padding:26px 24px;color:#e3c9c9;">
        <p style="margin:0 0 10px;color:#fca5a5;font-size:12px;font-weight:bold;">BRANDNEST &middot; A PARTNERSHIP FIRM</p>
        <p style="margin:0;color:#e3c9c9;font-size:12px;line-height:1.8;">
          <strong>Dev Dharrshan</strong> &middot; CEO &nbsp;|&nbsp;
          <strong>Ranjani</strong> &middot; CCO &nbsp;|&nbsp;
          <strong>Manju Sri</strong> &middot; CFO
        </p>
        <p style="margin:12px 0 0;color:#c9aaaa;font-size:12px;">Questions? Reply to this email or contact <a href="mailto:info@brandnest.in" style="color:#fca5a5;">info@brandnest.in</a>.</p>
      </td></tr>
    </table>
  </td></tr>
</table>`
}

export function brandnestTextForBody(body: string) {
  if (body.includes(corporateFooter)) return body
  return [body.trim(), corporateFooter].filter(Boolean).join('\n\n')
}

export const brandnestCorporateHtml = brandnestHtmlForBody(`<p style="margin:0 0 20px;">Dear recipient,</p>
<p style="margin:0 0 20px;">Write your message here.</p>
<p style="margin:0;">Warm regards,<br><strong>Team Brandnest</strong></p>`)

export const brandnestCorporateText = brandnestTextForBody(`Dear recipient,

Write your message here.

Warm regards,
Team Brandnest`)
