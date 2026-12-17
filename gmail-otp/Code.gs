/**
 * NAZDIK Gmail OTP relay
 * Deploy this Apps Script as a Web App (Execute as: Me; access: Anyone).
 * Run createRelaySecret() once, then copy the logged value into Cloudflare
 * as the Worker secret GMAIL_RELAY_SECRET. Never publish that value.
 */

function createRelaySecret() {
  const secret = [
    Utilities.getUuid(),
    Utilities.getUuid(),
    Utilities.getUuid(),
    Utilities.getUuid()
  ].join('');
  PropertiesService.getScriptProperties().setProperty('NAZDIK_RELAY_SECRET', secret);
  console.log('Copy this value once into Cloudflare Worker secret GMAIL_RELAY_SECRET:');
  console.log(secret);
}

function doGet() {
  return json_({ ok: true, service: 'nazdik-gmail-relay' });
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const savedSecret = PropertiesService.getScriptProperties().getProperty('NAZDIK_RELAY_SECRET');
    if (!savedSecret || !payload.secret || payload.secret !== savedSecret) {
      return json_({ ok: false, error: 'UNAUTHORIZED' });
    }

    const email = String(payload.email || '').trim().toLowerCase();
    const code = String(payload.code || '').trim();
    if (!/^\\S+@\\S+\\.\\S+$/.test(email) || !/^\\d{6}$/.test(code)) {
      return json_({ ok: false, error: 'INVALID_INPUT' });
    }

    const subject = 'کد ورود نزدیک';
    const textBody = 'کد ورود نزدیک: ' + code + '\\nاین کد تا ۱۰ دقیقه معتبر است.';
    const htmlBody =
      '<div style="font-family:Arial,sans-serif;direction:rtl;text-align:center;padding:24px">' +
      '<h2>کد ورود نزدیک</h2>' +
      '<p style="font-size:30px;letter-spacing:8px;font-weight:bold">' + code + '</p>' +
      '<p>این کد تا ۱۰ دقیقه معتبر است.</p></div>';

    GmailApp.sendEmail(email, subject, textBody, {
      htmlBody: htmlBody,
      name: 'نزدیک'
    });
    return json_({ ok: true });
  } catch (err) {
    console.error('NAZDIK relay error: ' + String(err && err.message || err));
    return json_({ ok: false, error: 'SEND_FAILED' });
  }
}

function json_(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
