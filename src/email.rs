use std::time::Duration;

use lettre::{
    message::{Mailbox, MultiPart, SinglePart},
    transport::smtp::authentication::Credentials,
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
};

use crate::config::Config;

pub fn html_escape(s: &str) -> String {
    s.replace('&', "\u{26}amp;")
        .replace('<', "\u{26}lt;")
        .replace('>', "\u{26}gt;")
        .replace('"', "\u{26}quot;")
        .replace('\'', "\u{26}#39;")
}

pub fn build_email_html(
    title: &str,
    greeting: &str,
    intro: &str,
    cta_text: &str,
    cta_url: &str,
    footer_note: &str,
) -> String {
    let cta_block = if !cta_text.is_empty() && !cta_url.is_empty() {
        let u = html_escape(cta_url);
        format!(
            r#"<tr><td style="padding:24px 0 18px 0;text-align:center;">
                <a href="{u}" target="_blank" style="display:inline-block;background:linear-gradient(135deg,#38bdf8,#6366f1);color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:13px 28px;border-radius:10px;">{}</a>
               </td></tr>
               <tr><td style="padding:0 0 18px 0;font-size:12px;line-height:1.5;color:#94a3b8;word-break:break-all;">
                Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
                <a href="{u}" style="color:#38bdf8;text-decoration:underline;">{u}</a>
               </td></tr>"#,
            html_escape(cta_text)
        )
    } else {
        String::new()
    };

    format!(
        r#"<!DOCTYPE html>
<html lang="es"><body style="margin:0;padding:24px;background:#0b0f19;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#111827;border:1px solid #1f2937;border-radius:16px;padding:28px;">
  <tr><td style="font-size:20px;font-weight:800;color:#38bdf8;padding-bottom:14px;">StrataGrid</td></tr>
  <tr><td style="font-size:18px;font-weight:700;color:#f8fafc;padding-bottom:12px;">{}</td></tr>
  <tr><td style="font-size:14px;line-height:1.6;color:#cbd5e1;padding-bottom:12px;">{greeting}</td></tr>
  <tr><td style="font-size:14px;line-height:1.6;color:#cbd5e1;">{intro}</td></tr>
  {cta_block}
  <tr><td style="padding-top:16px;border-top:1px solid #1f2937;font-size:12px;color:#64748b;">{}</td></tr>
</table></body></html>"#,
        html_escape(title),
        html_escape(footer_note)
    )
}

pub async fn deliver_email(
    cfg: &Config,
    to_email: &str,
    subject: &str,
    text_body: &str,
    html_body: &str,
    reply_to: Option<&str>,
) -> Result<(), String> {
    if cfg.smtp_host.is_empty() {
        tracing::warn!("[DEV EMAIL] to={to_email} subject={subject}\n{text_body}");
        return Ok(());
    }

    let from_str = if cfg.smtp_from.contains('<') {
        cfg.smtp_from.clone()
    } else {
        format!("StrataGrid <{}>", cfg.smtp_from)
    };
    let from_box: Mailbox = from_str.parse().map_err(|e| format!("SMTP_FROM inválido: {e}"))?;
    let to_box: Mailbox = to_email.parse().map_err(|e| format!("Destino inválido: {e}"))?;

    let mut builder = Message::builder().from(from_box).to(to_box).subject(subject);
    if let Some(rt) = reply_to.filter(|s| !s.trim().is_empty()) {
        if let Ok(rt_box) = rt.parse::<Mailbox>() {
            builder = builder.reply_to(rt_box);
        }
    }

    let email = builder
        .multipart(
            MultiPart::alternative()
                .singlepart(SinglePart::plain(text_body.to_string()))
                .singlepart(SinglePart::html(html_body.to_string())),
        )
        .map_err(|e| format!("Error armando correo: {e}"))?;

    let mut transport_builder = if cfg.smtp_port == 465 {
        AsyncSmtpTransport::<Tokio1Executor>::relay(&cfg.smtp_host)
            .map_err(|e| format!("Error SMTP SSL: {e}"))?
            .port(cfg.smtp_port)
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&cfg.smtp_host)
            .map_err(|e| format!("Error SMTP STARTTLS: {e}"))?
            .port(cfg.smtp_port)
    }
    .timeout(Some(Duration::from_secs(15)));

    if !cfg.smtp_user.is_empty() {
        transport_builder = transport_builder
            .credentials(Credentials::new(cfg.smtp_user.clone(), cfg.smtp_password.clone()));
    }

    let mailer = transport_builder.build();
    mailer
        .send(email)
        .await
        .map_err(|e| format!("Error enviando correo: {e}"))?;
    Ok(())
}

pub async fn send_verification_email(
    cfg: &Config,
    to_email: &str,
    username: &str,
    verify_url: &str,
    code: &str,
) -> Result<(), String> {
    let subject = "Verifica tu cuenta en StrataGrid";
    let text_body = format!(
        "Hola {username},\n\n\
         Tu código de verificación (válido por 15 minutos): {code}\n\n\
         También puedes abrir este enlace (válido por 24 horas):\n{verify_url}\n\n\
         Si no solicitaste esta cuenta, ignora este mensaje.\n"
    );
    let intro = format!(
        "Tu código de verificación es:<div style='margin:14px 0;padding:14px;text-align:center;font-size:26px;font-weight:800;letter-spacing:6px;background:#0b0f19;border:1px solid #38bdf8;border-radius:10px;color:#38bdf8;'>{}</div>\
         O haz clic en el siguiente botón para verificar automáticamente (válido por 24 horas):",
        html_escape(code)
    );
    let html_body = build_email_html(
        "Verifica tu correo electrónico",
        &format!("Hola <strong style='color:#f8fafc;'>{}</strong>,", html_escape(username)),
        &intro,
        "Verificar mi cuenta",
        verify_url,
        "Si no solicitaste esta cuenta, puedes ignorar este mensaje.",
    );
    deliver_email(cfg, to_email, subject, &text_body, &html_body, None).await
}

pub async fn send_email_change_notice(
    cfg: &Config,
    to_email: &str,
    username: &str,
) -> Result<(), String> {
    let subject = "Actualización de correo en StrataGrid";
    let text_body = format!(
        "Hola {username},\n\n\
         Un administrador ha registrado este correo electrónico ({to_email}) en tu cuenta de StrataGrid.\n\
         Si no reconoces este cambio, contacta al administrador del sistema.\n"
    );
    let html_body = build_email_html(
        "Correo actualizado en tu cuenta",
        &format!("Hola <strong style='color:#f8fafc;'>{}</strong>,", html_escape(username)),
        &format!(
            "Un administrador ha asociado esta dirección de correo (<strong style='color:#38bdf8;'>{}</strong>) a tu cuenta de <strong>StrataGrid</strong>.",
            html_escape(to_email)
        ),
        "Ir a StrataGrid",
        &cfg.public_base_url,
        "Si no reconoces esta modificación, comunícate con el administrador.",
    );
    deliver_email(cfg, to_email, subject, &text_body, &html_body, None).await
}
