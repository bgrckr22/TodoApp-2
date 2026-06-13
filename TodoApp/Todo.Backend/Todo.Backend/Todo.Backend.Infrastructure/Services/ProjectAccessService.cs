using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;

namespace Todo.Backend.Infrastructure.Services;

internal sealed class ProjectAccessService(
    IProjectRepository projectRepository,
    IProjectMembershipRepository membershipRepository,
    IBoardRepository boardRepository,
    INodeRepository nodeRepository,
    IUserFollowRepository followRepository
) : IProjectAccessService
{
    public async Task<ProjectAccessLevel> GetAccessForProjectAsync(Guid projectId, Guid userId, CancellationToken cancellationToken)
    {
        var project = await projectRepository.FirstOrDefaultAsync(
            p => p.Id == projectId && p.IsActive, cancellationToken);

        if (project is null)
            return ProjectAccessLevel.None;

        if (project.OwnerId == userId)
            return ProjectAccessLevel.Owner;

        var membership = await membershipRepository.FirstOrDefaultAsync(
            m => m.ProjectId == projectId
              && m.UserId == userId
              && m.Status == InvitationStatus.Accepted
              && m.IsActive,
            cancellationToken);

        if (membership is not null)
        {
            return membership.Role == ProjectRole.Editor
                ? ProjectAccessLevel.Editor
                : ProjectAccessLevel.Viewer;
        }

        return project.Visibility switch
        {
            ProjectVisibility.Public => ProjectAccessLevel.Viewer,
            ProjectVisibility.FriendsOnly =>
                await followRepository.AreMutualFollowersAsync(userId, project.OwnerId, cancellationToken)
                    ? ProjectAccessLevel.Viewer : ProjectAccessLevel.None,
            _ => ProjectAccessLevel.None,
        };
    }

    public async Task<ProjectAccessLevel> GetAccessForBoardAsync(Guid boardId, Guid userId, CancellationToken cancellationToken)
    {
        var board = await boardRepository.FirstOrDefaultAsync(
            b => b.Id == boardId && b.IsActive, cancellationToken);

        if (board is null)
            return ProjectAccessLevel.None;

        return await GetAccessForProjectAsync(board.ProjectId, userId, cancellationToken);
    }

    public async Task<ProjectAccessLevel> GetAccessForNodeAsync(Guid nodeId, Guid userId, CancellationToken cancellationToken)
    {
        var node = await nodeRepository.FirstOrDefaultAsync(
            n => n.Id == nodeId, cancellationToken);

        if (node is null)
            return ProjectAccessLevel.None;

        return await GetAccessForBoardAsync(node.BoardId, userId, cancellationToken);
    }
}
