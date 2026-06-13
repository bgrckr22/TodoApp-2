using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Hosting;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Auth.ForgotPassword;

public sealed record ForgotPasswordCommand(string Email) : IRequest<Result<string>>;

internal sealed class ForgotPasswordCommandHandler(
    UserManager<AppUser> userManager,
    IHostEnvironment environment)
    : IRequestHandler<ForgotPasswordCommand, Result<string>>
{
    public async Task<Result<string>> Handle(ForgotPasswordCommand request, CancellationToken ct)
    {
        var user = await userManager.FindByEmailAsync(request.Email.Trim().ToLower());
        if (user is null)
            return Result<string>.Succeed(string.Empty); // Don't reveal if email exists

        var token = await userManager.GeneratePasswordResetTokenAsync(user);

        // SECURITY: the reset token must never be handed back over the API in production —
        // anyone who knows a victim's email could use it to take over the account.
        // TODO: send `token` via email once SMTP/SendGrid is wired up.
        if (!environment.IsDevelopment())
            return Result<string>.Succeed(string.Empty);

        return Result<string>.Succeed(token);
    }
}
