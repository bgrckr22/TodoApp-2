using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectMember.Command.UpdateRole;

public sealed record UpdateMemberRoleCommand(Guid MembershipId, ProjectRole Role) : IRequest<Result<string>>;

internal sealed class UpdateMemberRoleCommandHandler(
    IProjectMembershipRepository membershipRepo,
    IProjectRepository projectRepo,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<UpdateMemberRoleCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UpdateMemberRoleCommand request, CancellationToken cancellationToken)
    {
        var membership = await membershipRepo.FirstOrDefaultAsync(
            m => m.Id == request.MembershipId && m.IsActive, cancellationToken);

        if (membership is null)
            return Result<string>.Failure("Membership not found.");

        var project = await projectRepo.FirstOrDefaultAsync(
            p => p.IsActive && p.Id == membership.ProjectId, cancellationToken);

        if (project?.OwnerId != userContext.UserId)
            return Result<string>.Failure("Only the project owner can change roles.");

        membership.Role = request.Role;
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Result<string>.Succeed("Role updated.");
    }
}
