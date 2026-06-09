using GenericRepository;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository;

internal sealed class ProjectStarRepository
    : Repository<ProjectStar, ApplicationDbContext>, IProjectStarRepository
{
    public ProjectStarRepository(ApplicationDbContext context) : base(context) { }
}
