using AutoMapper;
using GenericRepository;
using MediatR;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Command.Create
{
    public sealed record CreateProjectCommand(
           string Name,
           string? Description,
           Guid OwnerId,
           string? CoverImageUrl,
           bool IsPublic,
           DateTime CreatedDate,
           bool IsActive = true
       ) : IRequest<Result<string>>;

    internal sealed class CreateProjectCommandHandler(
        IProjectRepository projectRepository,
        IUnitOfWork unitOfWork,
        IMapper mapper)
        : IRequestHandler<CreateProjectCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(CreateProjectCommand request, CancellationToken cancellationToken)
        {
            if (request == null)
            {
                return Result<string>.Failure("Request is null");
            }

            bool projectExists = await projectRepository.AnyAsync(
                p => p.IsActive &&
                     p.OwnerId == request.OwnerId &&
                     p.Name.ToLower() == request.Name.ToLower(),
                cancellationToken);

            if (projectExists)
            {
                return Result<string>.Failure("You already have a project with this name.");
            }

            Domain.Entities.Project project = mapper.Map<Domain.Entities.Project>(request);

            await projectRepository.AddAsync(project, cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(project.Id.ToString());
        }
    }
}
