using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Command.Delete
{
    public sealed record DeleteProjectCommand(
        Guid Id
    ) : IRequest<Result<string>>;

    internal sealed class DeleteProjectCommandHandler(
    IProjectRepository projectRepository,
    IUnitOfWork unitOfWork,
    IUserContext userContext)
    : IRequestHandler<DeleteProjectCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(
            DeleteProjectCommand request,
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

            project.IsActive = false;

            projectRepository.Update(project);

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed("Deleted");
        }
    }
}
