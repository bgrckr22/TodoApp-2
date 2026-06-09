using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Command.Update
{
    public sealed record UpdateProjectCommand(
      Guid Id,
      string Name,
      string? Description,
      string? Tags = null
  ) : IRequest<Result<string>>;

    internal sealed class UpdateProjectCommandHandler(
    IProjectRepository projectRepository,
    IUnitOfWork unitOfWork,
    IUserContext userContext)
    : IRequestHandler<UpdateProjectCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(
            UpdateProjectCommand request,
            CancellationToken cancellationToken)
        {
            var project = await projectRepository
                .FirstOrDefaultAsync(
                    p => p.Id == request.Id &&
                         p.OwnerId == userContext.UserId,
                    cancellationToken);

            if (project is null)
            {
                return Result<string>.Failure("Project not found");
            }

            project.Name = request.Name;
            project.Description = request.Description;
            project.Tags = TagHelper.Normalize(request.Tags);

            projectRepository.Update(project);

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed("Updated");
        }
    }
}
