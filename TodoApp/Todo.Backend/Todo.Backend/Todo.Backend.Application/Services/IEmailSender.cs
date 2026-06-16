namespace Todo.Backend.Application.Services;

/// <summary>
/// Abstraction over transactional e-mail delivery (SMTP / provider).
/// Implemented in the Infrastructure layer and auto-registered via Scrutor.
/// </summary>
public interface IEmailSender
{
    Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken cancellationToken = default);
}
