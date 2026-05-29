using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectMember.Command.Accept;

public sealed record AcceptInvitationCommand(Guid MembershipId) : IRequest<Result<string>>;

internal sealed class AcceptInvitationCommandHandler(
    IProjectMembershipRepository repo,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<AcceptInvitationCommand, Result<string>>
{
    public async Task<Result<string>> Handle(AcceptInvitationCommand request, CancellationToken cancellationToken)
    {
        var membership = await repo.FirstOrDefaultAsync(
            m => m.Id == request.MembershipId
              && m.UserId == userContext.UserId
              && m.IsActive, cancellationToken);

        if (membership is null)
            return Result<string>.Failure("Invitation not found.");

        if (membership.Status != InvitationStatus.Pending)
            return Result<string>.Failure("This invitation is no longer pending.");

        membership.Status     = InvitationStatus.Accepted;
        membership.AcceptedAt = DateTime.UtcNow;

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Result<string>.Succeed("Invitation accepted.");
    }
}
