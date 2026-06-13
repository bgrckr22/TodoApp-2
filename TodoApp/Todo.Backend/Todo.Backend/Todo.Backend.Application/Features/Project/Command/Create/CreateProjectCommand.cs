using AutoMapper;
using GenericRepository;
using MediatR;
using Microsoft.AspNetCore.Http;
using System.Security.Claims;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Command.Create
{
    public sealed record CreateProjectCommand(
           string Name,
           string? Description,
           string? CoverImageUrl,
           ProjectVisibility Visibility = ProjectVisibility.Private,
           string? Tags = null
       ) : IRequest<Result<string>>;

    internal sealed class CreateProjectCommandHandler(
        IProjectRepository projectRepository,
        IUnitOfWork unitOfWork,
        IUserContext userContext
        )
        : IRequestHandler<CreateProjectCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(
            CreateProjectCommand request,
            CancellationToken cancellationToken)
        {
            if (request == null)
            {
                return Result<string>.Failure("Request is null");
            }
            var userId = userContext.UserId;

            if (userId == Guid.Empty)
            {
                return Result<string>.Failure("User not found");
            }

            bool projectExists = await projectRepository.AnyAsync(
                p => p.IsActive &&
                     p.OwnerId == userId &&
                     p.Name.ToLower() == request.Name.ToLower(),
                cancellationToken);

            if (projectExists)
            {
                return Result<string>.Failure(
                    "You already have a project with this name.");
            }

            Domain.Entities.Project project = new()
            {
                Name = request.Name,
                Description = request.Description,
                CoverImageUrl = request.CoverImageUrl,
                Visibility = request.Visibility,
                Tags = TagHelper.Normalize(request.Tags),

                OwnerId = userId,

                CreatedDate = DateTime.UtcNow,

                IsActive = true
            };

            await projectRepository.AddAsync(project, cancellationToken);

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(project.Id.ToString());
        }
    }
}
