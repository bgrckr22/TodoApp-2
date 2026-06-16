using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Auth.ConfirmEmail;

public sealed record ConfirmEmailCommand(string Email, string Token) : IRequest<Result<string>>;

internal sealed class ConfirmEmailCommandHandler(UserManager<AppUser> userManager)
    : IRequestHandler<ConfirmEmailCommand, Result<string>>
{
    public async Task<Result<string>> Handle(ConfirmEmailCommand request, CancellationToken ct)
    {
        var user = await userManager.FindByEmailAsync(request.Email.Trim().ToLower());
        if (user is null)
            return Result<string>.Failure("Geçersiz doğrulama bağlantısı.");

        if (user.EmailConfirmed)
            return Result<string>.Succeed("Hesabın zaten doğrulanmış. Giriş yapabilirsin.");

        var result = await userManager.ConfirmEmailAsync(user, request.Token);
        if (!result.Succeeded)
            return Result<string>.Failure("Doğrulama bağlantısı geçersiz veya süresi dolmuş.");

        return Result<string>.Succeed("Hesabın başarıyla doğrulandı. Artık giriş yapabilirsin.");
    }
}
