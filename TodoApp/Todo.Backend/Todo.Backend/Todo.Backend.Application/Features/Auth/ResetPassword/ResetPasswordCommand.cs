using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Auth.ResetPassword;

public sealed record ResetPasswordCommand(string Email, string Token, string NewPassword)
    : IRequest<Result<string>>;

internal sealed class ResetPasswordCommandHandler(UserManager<AppUser> userManager)
    : IRequestHandler<ResetPasswordCommand, Result<string>>
{
    public async Task<Result<string>> Handle(ResetPasswordCommand request, CancellationToken ct)
    {
        var user = await userManager.FindByEmailAsync(request.Email.Trim().ToLower());
        if (user is null)
            return Result<string>.Failure("Bu e-posta adresine kayıtlı hesap bulunamadı.");

        var result = await userManager.ResetPasswordAsync(user, request.Token, request.NewPassword);
        if (!result.Succeeded)
            return Result<string>.Failure(string.Join(" ", result.Errors.Select(e => e.Description)));

        return Result<string>.Succeed("Şifreniz başarıyla sıfırlandı.");
    }
}
