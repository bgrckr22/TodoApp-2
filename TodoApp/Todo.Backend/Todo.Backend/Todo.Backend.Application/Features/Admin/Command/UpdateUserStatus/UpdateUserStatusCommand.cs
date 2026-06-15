using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Admin.Command.UpdateUserStatus;

public sealed record UpdateUserStatusCommand(Guid UserId, bool IsActive) : IRequest<Result<string>>;

internal sealed class UpdateUserStatusCommandHandler(UserManager<AppUser> userManager)
    : IRequestHandler<UpdateUserStatusCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UpdateUserStatusCommand request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByIdAsync(request.UserId.ToString());
        if (user is null)
            return Result<string>.Failure("Kullanıcı bulunamadı");

        user.IsActive = request.IsActive;
        await userManager.UpdateAsync(user);

        return Result<string>.Succeed("Güncellendi");
    }
}
