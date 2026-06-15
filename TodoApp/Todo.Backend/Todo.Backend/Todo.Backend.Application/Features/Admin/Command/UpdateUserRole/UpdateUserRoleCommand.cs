using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Domain.Constants;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Admin.Command.UpdateUserRole;

public sealed record UpdateUserRoleCommand(Guid UserId, string Role) : IRequest<Result<string>>;

internal sealed class UpdateUserRoleCommandHandler(UserManager<AppUser> userManager)
    : IRequestHandler<UpdateUserRoleCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UpdateUserRoleCommand request, CancellationToken cancellationToken)
    {
        if (!Roles.All.Contains(request.Role))
            return Result<string>.Failure("Geçersiz rol");

        var user = await userManager.FindByIdAsync(request.UserId.ToString());
        if (user is null)
            return Result<string>.Failure("Kullanıcı bulunamadı");

        var currentRoles = await userManager.GetRolesAsync(user);
        if (currentRoles.Count > 0)
            await userManager.RemoveFromRolesAsync(user, currentRoles);

        await userManager.AddToRoleAsync(user, request.Role);

        return Result<string>.Succeed("Güncellendi");
    }
}
