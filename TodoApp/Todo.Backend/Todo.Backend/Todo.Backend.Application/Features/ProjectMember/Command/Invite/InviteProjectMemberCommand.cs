using GenericRepository;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectMember.Command.Invite;

public sealed record InviteProjectMemberCommand(
    Guid ProjectId,
    string EmailOrUsername,
    ProjectRole Role
) : IRequest<Result<string>>;

internal sealed class InviteProjectMemberCommandHandler(
    IProjectMembershipRepository membershipRepo,
    IProjectRepository projectRepo,
    IUserContext userContext,
    UserManager<AppUser> userManager,
    IUnitOfWork unitOfWork
) : IRequestHandler<InviteProjectMemberCommand, Result<string>>
{
    public async Task<Result<string>> Handle(InviteProjectMemberCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var project = await projectRepo.FirstOrDefaultAsync(
            p => p.IsActive && p.Id == request.ProjectId, cancellationToken);

        if (project is null)
            return Result<string>.Failure("Project not found.");

        bool isOwner = project.OwnerId == callerId;

        if (!isOwner)
        {
            var callerMembership = await membershipRepo.FirstOrDefaultAsync(
                m => m.ProjectId == request.ProjectId
                  && m.UserId == callerId
                  && m.Status == InvitationStatus.Accepted
                  && m.IsActive, cancellationToken);

            if (callerMembership?.Role != ProjectRole.Editor)
                return Result<string>.Failure("Only the owner or an editor can invite members.");
        }

        // Search by email first, then by username
        var invitedUser = await userManager.FindByEmailAsync(request.EmailOrUsername)
                       ?? await userManager.FindByNameAsync(request.EmailOrUsername);

        if (invitedUser is null)
            return Result<string>.Failure("No user found with that e-mail or username.");

        if (invitedUser.Id == callerId)
            return Result<string>.Failure("You cannot invite yourself.");

        // Check all existing memberships (active OR inactive) — the unique index covers every row
        var existing = await membershipRepo.FirstOrDefaultAsync(
            m => m.ProjectId == request.ProjectId && m.UserId == invitedUser.Id, cancellationToken);

        if (existing is not null)
        {
            if (existing.IsActive && existing.Status == InvitationStatus.Accepted)
                return Result<string>.Failure("This user is already a member of the project.");

            if (existing.IsActive && existing.Status == InvitationStatus.Pending)
                return Result<string>.Failure("This user already has a pending invitation.");

            // Declined invitation — reactivate as a fresh invitation
            existing.IsActive       = true;
            existing.Status         = InvitationStatus.Pending;
            existing.Role           = request.Role;
            existing.InvitedAt      = DateTime.UtcNow;
            existing.InvitedByUserId = callerId;
            await unitOfWork.SaveChangesAsync(cancellationToken);
            return Result<string>.Succeed(existing.Id.ToString());
        }

        try
        {
            var membership = new ProjectMembership
            {
                ProjectId        = request.ProjectId,
                UserId           = invitedUser.Id,
                InvitedByUserId  = callerId,
                Role             = request.Role,
                Status           = InvitationStatus.Pending,
                InvitedAt        = DateTime.UtcNow,
                IsActive         = true,
                CreatedDate      = DateTime.UtcNow,
            };

            await membershipRepo.AddAsync(membership, cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(membership.Id.ToString());
        }
        catch (Exception ex)
        {
            return Result<string>.Failure(500, ex.InnerException?.Message ?? ex.Message);
        }
    }
}
