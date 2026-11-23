const tls = require('tls');
const pool = require('../db');

// Fallback credentials matching Nodejs-2.0
const DEFAULT_SMTP_HOST = process.env.SMTP_HOST || 'smtpout.secureserver.net';
const DEFAULT_SMTP_PORT = Number(process.env.SMTP_PORT) || 465;
const DEFAULT_USER = process.env.GMAIL_USERNAME || process.env.SMTP_USER || 'hello@avchamps.com';
const DEFAULT_PASS = process.env.GMAIL_PASSWORD || process.env.SMTP_PASS || 'Bl@ckh0r5e@2027!';
const ADMIN_EMAIL = process.env.ADMIN_NOTIFY_EMAIL || 'support@avchamps.com';
const SECONDARY_ADMIN_EMAIL = process.env.SECONDARY_ADMIN_EMAIL || 'hello@avchamps.com';

// Fetch active credentials from avchamps Credentials table if available
async function getEmailCredentials() {
  return new Promise((resolve) => {
    const sql = `
      SELECT username, password 
      FROM avchamps.Credentials 
      WHERE isActive = 1 AND LOWER(service) IN ('email', 'mail', 'smtp')
      ORDER BY id DESC LIMIT 1
    `;
    pool.query(sql, (err, rows) => {
      if (!err && rows && rows.length > 0 && rows[0].username && rows[0].password) {
        return resolve({
          username: rows[0].username,
          password: rows[0].password
        });
      }
      return resolve({
        username: DEFAULT_USER,
        password: DEFAULT_PASS
      });
    });
  });
}

function chunkBase64(b64) {
  if (!b64) return '';
  return b64.match(/.{1,76}/g)?.join('\r\n') || b64;
}

// Lightweight native TLS SMTP client (Zero external dependencies)
function sendSmtpMailOverTls({ host, port, username, password, to, subject, html, fromName = 'AV Champs' }) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        host,
        port,
        servername: host,
        rejectUnauthorized: false
      },
      () => {
        let step = 0;
        let response = '';

        const send = (cmd) => {
          socket.write(cmd + '\r\n');
        };

        socket.on('data', (data) => {
          response = data.toString();

          if (step === 0 && response.startsWith('220')) {
            step = 1;
            send(`EHLO ${host}`);
          } else if (step === 1 && response.startsWith('250')) {
            step = 2;
            send('AUTH LOGIN');
          } else if (step === 2 && response.startsWith('334')) {
            step = 3;
            send(Buffer.from(username).toString('base64'));
          } else if (step === 3 && response.startsWith('334')) {
            step = 4;
            send(Buffer.from(password).toString('base64'));
          } else if (step === 4 && response.startsWith('235')) {
            step = 5;
            send(`MAIL FROM:<${username}>`);
          } else if (step === 5 && response.startsWith('250')) {
            step = 6;
            send(`RCPT TO:<${to}>`);
          } else if (step === 6 && response.startsWith('250')) {
            step = 7;
            send('DATA');
          } else if (step === 7 && response.startsWith('354')) {
            step = 8;
            const boundary = `----=_Part_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
            const plainText = (html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            const b64Text = chunkBase64(Buffer.from(plainText, 'utf8').toString('base64'));
            const b64Html = chunkBase64(Buffer.from(html || '', 'utf8').toString('base64'));
            const dateStr = new Date().toUTCString();

            const messageLines = [
              `Date: ${dateStr}`,
              `From: "${fromName}" <${username}>`,
              `To: <${to}>`,
              `Subject: =?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`,
              'MIME-Version: 1.0',
              `Content-Type: multipart/alternative; boundary="${boundary}"`,
              '',
              `--${boundary}`,
              'Content-Type: text/plain; charset=UTF-8',
              'Content-Transfer-Encoding: base64',
              '',
              b64Text,
              '',
              `--${boundary}`,
              'Content-Type: text/html; charset=UTF-8',
              'Content-Transfer-Encoding: base64',
              '',
              b64Html,
              '',
              `--${boundary}--`,
              '.'
            ];

            const message = messageLines.join('\r\n');
            send(message);
          } else if (step === 8 && response.startsWith('250')) {
            step = 9;
            send('QUIT');
            resolve({ success: true, message: 'Email sent successfully via TLS SMTP' });
          } else if (response.startsWith('4') || response.startsWith('5')) {
            reject(new Error(`SMTP Error at step ${step}: ${response.trim()}`));
          }
        });

        socket.on('error', (err) => {
          reject(err);
        });

        socket.setTimeout(15000, () => {
          socket.destroy();
          reject(new Error('SMTP TLS socket timed out'));
        });
      }
    );
  });
}

// Higher level mail sender that tries nodemailer if present, or native TLS SMTP
async function sendMail({ to, subject, html, fromName }) {
  const { username, password } = await getEmailCredentials();

  // Try nodemailer first if available
  try {
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      host: DEFAULT_SMTP_HOST,
      port: DEFAULT_SMTP_PORT,
      secure: true,
      auth: { user: username, pass: password },
      tls: { rejectUnauthorized: false }
    });

    return await transporter.sendMail({
      from: `"${fromName || 'AV Champs'}" <${username}>`,
      to,
      subject,
      html
    });
  } catch (nmErr) {
    // Fall back to native TLS SMTP implementation
    return await sendSmtpMailOverTls({
      host: DEFAULT_SMTP_HOST,
      port: DEFAULT_SMTP_PORT,
      username,
      password,
      to,
      subject,
      html,
      fromName
    });
  }
}

// Dispatch notifications for new Support Ticket / Feedback matching Nodejs-2.0
async function sendTicketCreatedNotification({ ticketId, user_email, user_name, rating, category, message, device_info }) {
  const timeStr = new Date().toLocaleString('en-US', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC';
  const cleanName = user_name || 'AV Champ';

  // 1. Send official "Thank You!" confirmation email to user (Exact Nodejs-2.0 Feedback template)
  if (user_email && user_email.includes('@') && !user_email.includes('guest@avcad.com')) {
    const userSubject = 'Feedback Received! We will Connect with You Shortly';
    const userHtml = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Thank You!</title>
    <style>
        body { margin: 0; padding: 0; font-family: Arial, sans-serif; -webkit-font-smoothing: antialiased; }
        table { border-collapse: collapse; }
        @media screen and (max-width: 600px) {
            .container { width: 100% !important; padding: 0 15px !important; }
            .content { padding: 30px 15px !important; }
            .header-icon { width: 60px !important; height: 60px !important; }
            .header-title { font-size: 30px !important; }
        }
    </style>
</head>
<body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f4f7f6;">
    <table width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color: #f4f7f6;">
        <tr>
            <td align="center" style="padding: 40px 0;">
                <table class="container" width="600" border="0" cellpadding="0" cellspacing="0" style="width: 100%; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #dfe3e8;">
                    <tr>
                        <td align="center" class="content" style="padding: 40px 40px 30px 40px;">
                            <img src="https://img.icons8.com/fluency/96/confetti.png" alt="Welcome!" width="80" height="80" class="header-icon" style="display: block; margin-bottom: 20px;">
                            <h1 class="header-title" style="font-family: Arial, sans-serif; font-size: 42px; font-weight: bold; color: #1c293b; margin: 0;">
                               Thank You!
                            </h1>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 0 40px 30px 40px; font-family: Arial, sans-serif; font-size: 16px; line-height: 1.7; color: #555555;">
                            <p style="margin: 0 0 20px;">Dear ${cleanName},</p>
                            <p style="margin: 0 0 20px;">
                               We sincerely appreciate your valuable feedback and support inquiry! Your thoughts help us grow and make the AV Champs community even better.
                            </p>
                            <p style="margin: 0 0 24px;">
                               Our team will review your inquiry (Ticket #${ticketId}) and get back to you shortly.
                            </p>
                            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 20px;">
                              <div style="font-size: 13px; color: #64748b; margin-bottom: 4px;"><strong>Category:</strong> ${category || 'General'}</div>
                              <div style="font-size: 13px; color: #334155; white-space: pre-wrap;"><strong>Your Note:</strong> ${message}</div>
                            </div>
                            <h3 style="font-family: Arial, sans-serif; font-size: 18px; font-weight: bold; color: #1c293b; margin: 0 0 16px 0;">
                               🎯 Start Earning Coins Today:
                            </h3>
                            <p style="margin: 0 0 24px;">
                                At AV Champs, every action you take matters - and it's rewarded! Earn 50 to 250 Coins by completing simple community activities like updating your profile, posting a review, or sharing CAD designs.
                            </p>
                            <p style="margin: 0 0 24px;">
                                👉 Visit our Rewards section to discover all the ways you can earn coins and redeem exciting gifts. Start engaging, start earning!
                            </p>
                            <p style="margin: 30px 0 20px;">
                                Need a hand? Our friendly team is here to help! Reach out to us at <a href="mailto:hello@avchamps.com" style="color: #007bff; text-decoration: none;">hello@avchamps.com</a>.
                            </p>
                            <p style="margin: 0 0 20px;">
                                Let's build, share, and succeed - together!
                            </p>
                            <p style="margin: 0; padding-top: 20px;"><strong>Warmly,</strong><br>The AV Champs Team</p>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 0 40px 30px 40px;">
                            <table width="100%" border="0" cellpadding="0" cellspacing="0">
                                <tr>
                                    <td style="border-top: 1px solid #eeeeee;">&nbsp;</td>
                                </tr>
                            </table>
                            <p style="font-family: Arial, sans-serif; font-size: 16px; color: #333333; text-align: center; margin: 30px 0 20px 0; font-weight: bold;">
                                Stay Connected:
                            </p>
                            <table width="100%" border="0" cellpadding="0" cellspacing="0">
                             <tr>
                                    <td align="center">
                                        <a href="https://www.linkedin.com/company/av-champs/" target="_blank" style="text-decoration: none; margin: 0 8px;"><img src="https://img.icons8.com/color/48/000000/linkedin.png" width="36" height="36" alt="LinkedIn"></a>
                                        <a href="https://www.facebook.com/profile.php?id=61558649983492" target="_blank"  style="text-decoration: none; margin: 0 8px;"><img src="https://img.icons8.com/color/48/000000/facebook-new.png" width="36" height="36" alt="Facebook"></a>
                                        <a  href="https://x.com/rgbaudiovideo" target="_blank" style="text-decoration: none; margin: 0 8px;"><img src="https://img.icons8.com/color/48/000000/twitterx.png" width="36" height="36" alt="X"></a>
                                        <a href="https://www.youtube.com/@AVChamps" target="_blank" style="text-decoration: none; margin: 0 8px;"><img src="https://img.icons8.com/color/48/000000/youtube-play.png" width="36" height="36" alt="YouTube"></a>
                                        <a href="https://www.instagram.com/av.champs"  target="_blank" style="text-decoration: none; margin: 0 8px;"><img src="https://img.icons8.com/color/48/000000/instagram-new.png" width="36" height="36" alt="Instagram"></a>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                </table>
                <table width="600" border="0" cellpadding="0" cellspacing="0" style="width: 100%; max-width: 600px; margin: 0 auto;">
                    <tr>
                        <td style="padding: 30px 20px; text-align: center;">
                            <p style="font-family: Arial, sans-serif; font-size: 12px; color: #999999; margin: 0 0 10px;">
                                Copyrights © 2025 AV CHAMPS. All rights reserved.
                            </p>
                            <p style="font-family: Arial, sans-serif; font-size: 12px; color: #999999; margin: 0;">
                                You are receiving this email because you submitted an inquiry or feedback on AV Architect Pro.
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
    `;

    sendMail({
      to: user_email,
      subject: userSubject,
      html: userHtml,
      fromName: 'AV Champs'
    }).catch((err) => {
      console.warn('[CAD-BE] User email dispatch warning:', err.message);
    });
  }

  // 2. Send review notification email to official AV Champs admin webmails (support@avchamps.com & hello@avchamps.com)
  const adminSubject = `[AV CAD Review] New Support/Feedback Ticket #${ticketId} from ${user_name || 'User'} (${user_email || 'guest'})`;
  const adminHtml = `
    <div style="max-width: 650px; margin: 0 auto; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #ffffff; color: #1e293b; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden;">
      <div style="background: #0f172a; padding: 20px 24px; color: #ffffff;">
        <h2 style="margin: 0; font-size: 18px; font-weight: 700;">AV CAD - New Support/Feedback Received (#${ticketId})</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #94a3b8;">Review submission details below and respond via Webmail</p>
      </div>
      <div style="padding: 24px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
          <tr><td style="padding: 6px 0; color: #64748b; width: 140px;">User Name:</td><td style="font-weight: 600;">${user_name || 'Unknown'}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">User Email:</td><td><a href="mailto:${user_email}" style="color: #0284c7; font-weight: 600;">${user_email}</a></td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Category:</td><td style="font-weight: 600; color: #0284c7;">${category}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Rating:</td><td>${rating || 5} Stars</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Device / Browser:</td><td style="font-family: monospace; font-size: 11px;">${device_info || 'Web CAD'}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Submitted At:</td><td>${timeStr}</td></tr>
        </table>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px;">
          <h4 style="margin: 0 0 8px; font-size: 12px; text-transform: uppercase; color: #475569;">Inquiry / Review Message:</h4>
          <div style="white-space: pre-wrap; font-size: 13px; line-height: 1.6; color: #0f172a;">${message}</div>
        </div>
        <div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">
          Reply directly to <a href="mailto:${user_email}" style="color: #0284c7;">${user_email}</a> or open the admin ticket inside the CAD Admin Portal.
        </div>
      </div>
    </div>
  `;

  // Dispatch to primary (support@avchamps.com) and secondary (hello@avchamps.com) admin mailboxes
  [ADMIN_EMAIL, SECONDARY_ADMIN_EMAIL].forEach(recipient => {
    if (recipient && recipient.includes('@')) {
      sendMail({
        to: recipient,
        subject: adminSubject,
        html: adminHtml,
        fromName: 'AV CAD System'
      }).catch((err) => {
        console.warn(`[CAD-BE] Admin review email dispatch warning for ${recipient}:`, err.message);
      });
    }
  });
}

module.exports = {
  getEmailCredentials,
  sendMail,
  sendTicketCreatedNotification
};
