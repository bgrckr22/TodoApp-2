using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectMember.Command.Decline;

public sealed record DeclineInvitationCommand(Guid MembershipId) : IRequest<Result<string>>;

internal sealed class DeclineInvitationCommandHandler(
    IProjectMembershipRepository repo,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<DeclineInvitationCommand, Result<string>>
{
    public async Task<Result<string>> Handle(DeclineInvitationCommand request, CancellationToken cancellationToken)
    {
        var membership = await repo.FirstOrDefaultAsync(
            m => m.Id == request.MembershipId
              && m.UserId == userContext.UserId
              && m.IsActive, cancellationToken);

        if (membership is null)
            return Result<string>.Failure("Invitation not found.");

        if (membership.Status != InvitationStatus.Pending)
            return Result<string>.Failure("This invitation is no longer pending.");

        membership.Status  = InvitationStatus.Declined;
        membership.IsActive = false;

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Result<string>.Succeed("Invitation declined.");
    }
}
