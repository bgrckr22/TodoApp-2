using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Todo.Backend.Application.Services;
using Todo.Backend.Domain.Constants;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Auth.Create;

public sealed record CreateUserCommand(
    string UserName,
    string Email,
    string FirstName,
    string LastName,
    string Password,
    bool EmailConfirmed = false,
    bool IsActive = true
) : IRequest<Result<bool>>;

internal sealed class CreateUserCommandHandler(
    UserManager<AppUser> userManager,
    IEmailSender emailSender,
    IConfiguration configuration,
    IHostEnvironment environment
) : IRequestHandler<CreateUserCommand, Result<bool>>
{
    public async Task<Result<bool>> Handle(CreateUserCommand request, CancellationToken cancellationToken)
    {
        bool isUserExist = await userManager.Users
            .AnyAsync(u => u.UserName == request.UserName || u.Email == request.Email, cancellationToken);
        if (isUserExist)
        {
            return Result<bool>.Failure("This email already using.");
        }

        AppUser user = new()
        {
            UserName = request.UserName,
            Email = request.Email,
            FirstName = request.FirstName,
            LastName = request.LastName,
            EmailConfirmed = request.EmailConfirmed,
            IsActive = request.IsActive
        };

        var result = await userManager.CreateAsync(user, request.Password);
        if (!result.Succeeded)
        {
            return Result<bool>.Failure(string.Join(", ", result.Errors.Select(e => e.Description)));
        }

        await userManager.AddToRoleAsync(user, Roles.User);

        // Public self-registration → e-mail activation. (Pre-confirmed users, e.g.
        // admin-created, skip this.) Sign-in is blocked until confirmed because
        // Identity is configured with RequireConfirmedEmail = true.
        if (!request.EmailConfirmed)
        {
            var token = await userManager.GenerateEmailConfirmationTokenAsync(user);
            var clientUrl = (configuration["App:ClientUrl"] ?? string.Empty).TrimEnd('/');
            var confirmLink = $"{clientUrl}/confirm-email" +
                $"?email={Uri.EscapeDataString(user.Email!)}" +
                $"&token={Uri.EscapeDataString(token)}";

            try
            {
                await emailSender.SendAsync(
                    user.Email!,
                    "Story Board — Hesabını doğrula",
                    EmailTemplates.ConfirmEmail(user.FirstName ?? string.Empty, confirmLink),
                    cancellationToken);
            }
            catch when (environment.IsDevelopment())
            {
                // Dev convenience: if SMTP isn't configured, auto-confirm so local
                // sign-in still works without an activation e-mail. NEVER in prod.
                var confirmToken = await userManager.GenerateEmailConfirmationTokenAsync(user);
                await userManager.ConfirmEmailAsync(user, confirmToken);
            }
        }

        return Result<bool>.Succeed(true);
    }
}
