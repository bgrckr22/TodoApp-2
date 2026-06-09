namespace Todo.Backend.Application.Common.Interfaces;

public enum ProjectAccessLevel
{
    None = 0,
    Viewer = 1,
    Editor = 2,
    Owner = 3
}

public interface IProjectAccessService
{
    Task<ProjectAccessLevel> GetAccessForProjectAsync(Guid projectId, Guid userId, CancellationToken cancellationToken);
    Task<ProjectAccessLevel> GetAccessForBoardAsync(Guid boardId, Guid userId, CancellationToken cancellationToken);
    Task<ProjectAccessLevel> GetAccessForNodeAsync(Guid nodeId, Guid userId, CancellationToken cancellationToken);
}
