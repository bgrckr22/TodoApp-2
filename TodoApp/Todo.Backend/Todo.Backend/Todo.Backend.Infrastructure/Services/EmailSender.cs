using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using Todo.Backend.Application.Services;
using Todo.Backend.Infrastructure.Options;

namespace Todo.Backend.Infrastructure.Services;

/// <summary>
/// SMTP-backed <see cref="IEmailSender"/> (MailKit). Auto-registered as scoped
/// via the Scrutor assembly scan (name matches the interface).
/// </summary>
internal sealed class EmailSender(IOptions<EmailOptions> options) : IEmailSender
{
    private readonly EmailOptions _options = options.Value;

    public async Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken cancellationToken = default)
    {
        if (!_options.IsConfigured)
            throw new InvalidOperationException(
                "E-posta gönderimi yapılandırılmamış. 'Email:UserName' ve 'Email:Password' değerlerini user-secrets ile ayarlayın.");

        var message = new MimeMessage();
        var fromAddress = string.IsNullOrWhiteSpace(_options.FromEmail) ? _options.UserName : _options.FromEmail;
        message.From.Add(new MailboxAddress(_options.FromName, fromAddress));
        message.To.Add(MailboxAddress.Parse(toEmail));
        message.Subject = subject;
        message.Body = new BodyBuilder { HtmlBody = htmlBody }.ToMessageBody();

        using var client = new SmtpClient();
        var secureOption = _options.UseStartTls ? SecureSocketOptions.StartTls : SecureSocketOptions.SslOnConnect;
        await client.ConnectAsync(_options.Host, _options.Port, secureOption, cancellationToken);
        await client.AuthenticateAsync(_options.UserName, _options.Password, cancellationToken);
        await client.SendAsync(message, cancellationToken);
        await client.DisconnectAsync(true, cancellationToken);
    }
}
