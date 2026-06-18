using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Todo.Backend.Application.Services;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Auth.ForgotPassword;

public sealed record ForgotPasswordCommand(string Email) : IRequest<Result<string>>;

internal sealed class ForgotPasswordCommandHandler(
    UserManager<AppUser> userManager,
    IEmailSender emailSender,
    IConfiguration configuration,
    IHostEnvironment environment)
    : IRequestHandler<ForgotPasswordCommand, Result<string>>
{
    public async Task<Result<string>> Handle(ForgotPasswordCommand request, CancellationToken ct)
    {
        var user = await userManager.FindByEmailAsync(request.Email.Trim().ToLower());
        if (user is null)
            return Result<string>.Succeed(string.Empty); // Don't reveal if email exists

        var token = await userManager.GeneratePasswordResetTokenAsync(user);

        var clientUrl = (configuration["App:ClientUrl"] ?? string.Empty).TrimEnd('/');
        var resetLink = $"{clientUrl}/reset-password" +
            $"?email={Uri.EscapeDataString(user.Email!)}" +
            $"&token={Uri.EscapeDataString(token)}";

        try
        {
            await emailSender.SendAsync(
                user.Email!,
                "Story Board — Şifre sıfırlama",
                EmailTemplates.ResetPassword(user.FirstName ?? string.Empty, resetLink),
                ct);
        }
        catch when (environment.IsDevelopment())
        {
            // Dev convenience: if SMTP isn't configured yet, hand the token back so
            // the reset flow can still be exercised locally. NEVER do this in prod.
            return Result<string>.Succeed(token);
        }

        // SECURITY: the token is delivered only via e-mail; never returned over the API.
        return Result<string>.Succeed(string.Empty);
    }
}
