using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectStar.Command.UpdateOrder;

public sealed record UpdateStarredProjectOrderCommand(List<Guid> ProjectIds) : IRequest<Result<string>>;

internal sealed class UpdateStarredProjectOrderCommandHandler(
    UserManager<AppUser> userManager,
    IUserContext userContext
) : IRequestHandler<UpdateStarredProjectOrderCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UpdateStarredProjectOrderCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var user = await userManager.FindByIdAsync(callerId.ToString());
        if (user is null)
            return Result<string>.Failure("Kullanıcı bulunamadı.");

        user.StarredProjectOrder = ProjectOrderHelper.ToCsv(request.ProjectIds);

        var result = await userManager.UpdateAsync(user);
        if (!result.Succeeded)
            return Result<string>.Failure(string.Join(", ", result.Errors.Select(e => e.Description)));

        return Result<string>.Succeed("Sıralama güncellendi.");
    }
}
