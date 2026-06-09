using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Command.UpdateVisibility
{
    public sealed record UpdateProjectVisibilityCommand(
        Guid ProjectId,
        bool IsPublic
    ) : IRequest<Result<string>>;

    internal sealed class UpdateProjectVisibilityCommandHandler(
        IProjectRepository projectRepository,
        IUnitOfWork unitOfWork,
        IUserContext userContext
    ) : IRequestHandler<UpdateProjectVisibilityCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(UpdateProjectVisibilityCommand request, CancellationToken cancellationToken)
        {
            var project = await projectRepository.FirstOrDefaultAsync(
                p => p.Id == request.ProjectId && p.IsActive, cancellationToken);

            if (project is null)
                return Result<string>.Failure("Project not found.");

            if (project.OwnerId != userContext.UserId)
                return Result<string>.Failure("Only the project owner can change visibility.");

            project.IsPublic = request.IsPublic;

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(project.IsPublic ? "Project is now public." : "Project is now private.");
        }
    }
}
