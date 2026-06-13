using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Command.UpdateVisibility
{
    public sealed record UpdateProjectVisibilityCommand(
        Guid ProjectId,
        ProjectVisibility Visibility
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

            project.Visibility = request.Visibility;

            await unitOfWork.SaveChangesAsync(cancellationToken);

            var message = project.Visibility switch
            {
                ProjectVisibility.Public => "Project is now public.",
                ProjectVisibility.FriendsOnly => "Project is now visible to friends only.",
                ProjectVisibility.Private => "Project is now private.",
                _ => "Visibility updated."
            };

            return Result<string>.Succeed(message);
        }
    }
}
