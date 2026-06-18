namespace Todo.Backend.Application.Services;

/// <summary>
/// Dependency-free HTML builders for the transactional e-mails.
/// Built with a table-based layout and inline styles so they render
/// consistently across every mail client (Gmail, Outlook, Apple Mail …).
/// </summary>
public static class EmailTemplates
{
    public static string ConfirmEmail(string firstName, string confirmUrl) => Shell(
        title: "Hesabını doğrula",
        intro: $"Merhaba {System.Net.WebUtility.HtmlEncode(firstName)},",
        body: "Story Board'a hoş geldin! 🚀 Hesabını oluşturduğun için teşekkürler. Yolculuğa başlamak için aşağıdaki butona tıklayarak e-posta adresini doğrula.",
        buttonText: "Hesabımı Doğrula",
        buttonUrl: confirmUrl,
        footer: "Bu hesabı sen oluşturmadıysan bu e-postayı güvenle yok sayabilirsin.");

    public static string ResetPassword(string firstName, string resetUrl) => Shell(
        title: "Şifre sıfırlama",
        intro: $"Merhaba {System.Net.WebUtility.HtmlEncode(firstName)},",
        body: "Şifreni sıfırlamak için bir istek aldık. Yeni bir şifre belirlemek için aşağıdaki butona tıkla. Güvenliğin için bu bağlantı kısa süre içinde geçerliliğini yitirir.",
        buttonText: "Şifremi Sıfırla",
        buttonUrl: resetUrl,
        footer: "Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin; şifren değişmez.");

    /// <summary>
    /// Branded, e-mail-client-safe HTML shell. Layout is table-based with inline
    /// styles (no &lt;style&gt; block) so Outlook & dark-mode clients behave.
    /// </summary>
    private static string Shell(string title, string intro, string body, string buttonText, string buttonUrl, string footer)
    {
        // Preview text shown in the inbox list before the mail is opened.
        var preheader = body.Length > 110 ? body[..110] + "…" : body;

        return $@"<!DOCTYPE html>
<html lang=""tr"" xmlns:v=""urn:schemas-microsoft-com:vml"" xmlns:o=""urn:schemas-microsoft-com:office:office"">
<head>
  <meta charset=""utf-8"">
  <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
  <meta http-equiv=""X-UA-Compatible"" content=""IE=edge"">
  <meta name=""x-apple-disable-message-reformatting"">
  <meta name=""color-scheme"" content=""dark"">
  <meta name=""supported-color-schemes"" content=""dark"">
  <title>{title}</title>
  <!--[if mso]>
  <style>* {{ font-family: 'Segoe UI', Arial, sans-serif !important; }}</style>
  <![endif]-->
</head>
<body style=""margin:0;padding:0;width:100%;background-color:#070a16;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;"">
  <div style=""display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#070a16;"">{preheader}&#847;&#847;&#847;&#847;&#847;&#847;&#847;&#847;&#847;&#847;</div>
  <table role=""presentation"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" bgcolor=""#070a16"" style=""background-color:#070a16;"">
    <tr>
      <td align=""center"" style=""padding:36px 16px;"">
        <table role=""presentation"" width=""600"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""width:600px;max-width:600px;"">

          <!-- Brand -->
          <tr>
            <td align=""center"" style=""padding:0 0 26px;"">
              <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"">
                <tr>
                  <td width=""44"" height=""44"" align=""center"" valign=""middle"" bgcolor=""#6366f1"" style=""width:44px;height:44px;border-radius:13px;background-image:linear-gradient(135deg,#6366f1 0%,#06b6d4 100%);font-family:'Segoe UI',Arial,sans-serif;font-size:22px;line-height:44px;color:#ffffff;text-align:center;"">&#10022;</td>
                  <td style=""padding-left:12px;font-family:'Segoe UI',Arial,sans-serif;font-size:23px;font-weight:800;color:#ffffff;letter-spacing:.4px;"">Story&nbsp;Board</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Card -->
          <tr>
            <td bgcolor=""#0f1428"" style=""background-color:#0f1428;border:1px solid #232a44;border-radius:20px;padding:42px 38px;"">
              <h1 style=""margin:0 0 18px;font-family:'Segoe UI',Arial,sans-serif;font-size:22px;font-weight:700;color:#ffffff;line-height:1.3;"">{title}</h1>
              <p style=""margin:0 0 10px;font-family:'Segoe UI',Arial,sans-serif;font-size:15px;color:#d3d9ec;line-height:1.6;"">{intro}</p>
              <p style=""margin:0 0 30px;font-family:'Segoe UI',Arial,sans-serif;font-size:15px;color:#9aa3c0;line-height:1.7;"">{body}</p>

              <!-- Bulletproof button -->
              <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" align=""center"" style=""margin:0 auto;"">
                <tr>
                  <td align=""center"" bgcolor=""#6366f1"" style=""border-radius:12px;background-image:linear-gradient(135deg,#6366f1 0%,#06b6d4 100%);"">
                    <a href=""{buttonUrl}"" target=""_blank"" style=""display:inline-block;padding:15px 38px;font-family:'Segoe UI',Arial,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;"">{buttonText}</a>
                  </td>
                </tr>
              </table>

              <!-- Divider -->
              <table role=""presentation"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:32px 0 0;""><tr><td height=""1"" style=""height:1px;line-height:1px;font-size:1px;background-color:#232a44;"">&nbsp;</td></tr></table>

              <p style=""margin:22px 0 0;font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#6b7392;line-height:1.6;"">Buton çalışmıyorsa bu bağlantıyı kopyalayıp tarayıcına yapıştır:</p>
              <p style=""margin:6px 0 0;font-family:'Segoe UI',Arial,sans-serif;font-size:12px;line-height:1.6;""><a href=""{buttonUrl}"" target=""_blank"" style=""color:#7c8cf8;word-break:break-all;text-decoration:none;"">{buttonUrl}</a></p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align=""center"" style=""padding:26px 14px 0;"">
              <p style=""margin:0 0 8px;font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#6b7392;line-height:1.6;"">{footer}</p>
              <p style=""margin:0;font-family:'Segoe UI',Arial,sans-serif;font-size:11px;color:#4a5170;"">&copy; 2026 Story Board &middot; Fikirlerini hikâyeye dönüştür.</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>";
    }
}
