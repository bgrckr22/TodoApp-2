using GenericRepository;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository;

internal sealed class ProjectMembershipRepository
    : Repository<ProjectMembership, ApplicationDbContext>, IProjectMembershipRepository
{
    public ProjectMembershipRepository(ApplicationDbContext context) : base(context) { }
}
