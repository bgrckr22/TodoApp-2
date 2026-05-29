using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectMember.Command.Remove;

public sealed record RemoveProjectMemberCommand(Guid ProjectId, Guid UserId) : IRequest<Result<string>>;

internal sealed class RemoveProjectMemberCommandHandler(
    IProjectMembershipRepository membershipRepo,
    IProjectRepository projectRepo,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<RemoveProjectMemberCommand, Result<string>>
{
    public async Task<Result<string>> Handle(RemoveProjectMemberCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var project = await projectRepo.FirstOrDefaultAsync(
            p => p.IsActive && p.Id == request.ProjectId, cancellationToken);

        if (project is null)
            return Result<string>.Failure("Project not found.");

        bool isOwner = project.OwnerId == callerId;
        bool isSelf  = request.UserId == callerId;

        if (!isOwner && !isSelf)
            return Result<string>.Failure("Only the project owner can remove members.");

        if (isOwner && request.UserId == callerId)
            return Result<string>.Failure("Owner cannot remove themselves.");

        var membership = await membershipRepo.FirstOrDefaultAsync(
            m => m.ProjectId == request.ProjectId
              && m.UserId == request.UserId
              && m.IsActive, cancellationToken);

        if (membership is null)
            return Result<string>.Failure("Member not found.");

        membership.IsActive = false;

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Result<string>.Succeed("Member removed.");
    }
}
