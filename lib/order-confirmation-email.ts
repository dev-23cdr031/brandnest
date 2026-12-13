export type OrderEmailData = {
  name: string
  service: string
  price: string
  budget: string
  company: string
  phone: string
  details: string
  orderId: string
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
        <td style="padding:10px 0;border-bottom:1px solid #352424;color:#a89a9a;font-size:13px;width:34%;vertical-align:top;">${label}</td>
        <td style="padding:10px 0;border-bottom:1px solid #352424;color:#ffffff;font-size:14px;line-height:1.5;vertical-align:top;">${escapeHtml(value)}</td>
      </tr>`
    : ''

export function orderConfirmationSubject(service: string) {
  return `Your Brandnest order is confirmed: ${service}`
}

export function orderConfirmationHtml(order: OrderEmailData, siteUrl: string) {
  const firstName = escapeHtml(order.name.split(' ')[0] || 'there')
  const reference = escapeHtml(order.orderId.slice(0, 8).toUpperCase())

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Your Brandnest order is confirmed</title>
  </head>
  <body style="margin:0;padding:0;background-color:#080808;font-family:Arial,Helvetica,sans-serif;color:#f8fafc;">
    <div style="display:none;font-size:1px;color:#080808;line-height:1px;max-height:0;overflow:hidden;">We received your order and will be in touch shortly.</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#080808;">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;border:1px solid #3c2020;border-radius:20px;background-color:#151010;">
            <tr>
              <td align="center" style="padding:38px 28px 16px;">
                <img src="${siteUrl}/brandnest-logo.png" width="72" height="72" alt="Brandnest logo" style="display:block;width:72px;height:72px;border-radius:50%;border:2px solid #7f1d1d;">
                <p style="margin:18px 0 0;color:#fca5a5;font-size:12px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;">Brandnest</p>
              </td>
            </tr>
            <tr>
              <td style="padding:10px 32px 8px;">
                <p style="margin:0 0 12px;color:#f87171;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;text-align:center;">Order received</p>
                <h1 style="margin:0;color:#ffffff;font-size:28px;line-height:1.25;text-align:center;">Thank you, ${firstName}!</h1>
                <p style="margin:16px 0 24px;color:#d4caca;font-size:16px;line-height:1.7;text-align:center;">We have received your order for <strong style="color:#ffffff;">${escapeHtml(order.service)}</strong>. Our team will review it and get in touch with you shortly.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 8px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #7f1d1d;border-radius:14px;background-color:#1d0f0f;">
                  <tr>
                    <td style="padding:8px 20px 10px;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                        ${row('Reference', `#${reference}`)}
                        ${row('Service', order.service)}
                        ${row('Price', order.price)}
                        ${row('Budget', order.budget)}
                        ${row('Company', order.company)}
                        ${row('Phone', order.phone)}
                        ${row('Your details', order.details)}
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:24px 32px 28px;">
                <a href="${siteUrl}/my-orders" style="display:inline-block;padding:13px 28px;border-radius:999px;background-color:#dc2626;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">View my orders</a>
                <p style="margin:20px 0 0;color:#b9aaaa;font-size:13px;line-height:1.7;">Questions? Simply reply to this email and we will help.</p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:22px 28px 28px;border-top:1px solid #352424;">
                <p style="margin:0;color:#fca5a5;font-size:13px;font-weight:bold;">A partnership firm.</p>
                <p style="margin:10px 0 0;color:#8f8080;font-size:11px;line-height:1.7;">
                  <strong style="color:#b9aaaa;">Dev Dharrshan</strong> &middot; CEO &nbsp;|&nbsp;
                  <strong style="color:#b9aaaa;">Ranjani</strong> &middot; CCO &nbsp;|&nbsp;
                  <strong style="color:#b9aaaa;">Priyanka</strong> &middot; CAO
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

export function orderConfirmationText(order: OrderEmailData) {
  return [
    `Thank you, ${order.name.split(' ')[0] || 'there'}!`,
    '',
    `We received your order for ${order.service}. Our team will be in touch shortly.`,
    `Reference: #${order.orderId.slice(0, 8).toUpperCase()}`,
    `Price: ${order.price}`,
    '',
    'Brandnest - Dev Dharrshan (CEO), Ranjani (CCO), Priyanka (CAO)',
  ].join('\n')
}
