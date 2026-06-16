namespace Todo.Backend.Infrastructure.Options;

/// <summary>
/// SMTP settings bound from the "Email" configuration section.
/// SECRET (Password) is supplied via user-secrets / environment variables —
/// never committed to appsettings.json. For Gmail use a 16-char App Password
/// (requires 2-Step Verification), NOT the account password.
/// </summary>
public sealed class EmailOptions
{
    public string Host { get; set; } = "smtp.gmail.com";
    public int Port { get; set; } = 587;
    public bool UseStartTls { get; set; } = true;

    /// <summary>Full Gmail address used to authenticate to SMTP.</summary>
    public string UserName { get; set; } = string.Empty;

    /// <summary>Gmail App Password (from user-secrets / env), NOT the account password.</summary>
    public string Password { get; set; } = string.Empty;

    /// <summary>From address shown to recipients. Falls back to <see cref="UserName"/> when empty.</summary>
    public string FromEmail { get; set; } = string.Empty;
    public string FromName { get; set; } = "Story Board";

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(UserName) && !string.IsNullOrWhiteSpace(Password);
}
