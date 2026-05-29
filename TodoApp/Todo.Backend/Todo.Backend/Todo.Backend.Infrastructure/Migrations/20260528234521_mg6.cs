using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Todo.Backend.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class mg6 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Restore Edges float columns (dropped when mg5 was reverted)
            migrationBuilder.AddColumn<double>(
                name: "SourceX", table: "Edges", type: "float", nullable: true);
            migrationBuilder.AddColumn<double>(
                name: "SourceY", table: "Edges", type: "float", nullable: true);
            migrationBuilder.AddColumn<double>(
                name: "TargetX", table: "Edges", type: "float", nullable: true);
            migrationBuilder.AddColumn<double>(
                name: "TargetY", table: "Edges", type: "float", nullable: true);

            // ProjectMemberships table
            migrationBuilder.CreateTable(
                name: "ProjectMemberships",
                columns: table => new
                {
                    Id              = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProjectId       = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId          = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InvitedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Role            = table.Column<int>(type: "int", nullable: false),
                    Status          = table.Column<int>(type: "int", nullable: false),
                    InvitedAt       = table.Column<DateTime>(type: "datetime2", nullable: false),
                    AcceptedAt      = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedDate     = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy       = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    UpdatedDate     = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedBy       = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    DeletedDate     = table.Column<DateTime>(type: "datetime2", nullable: true),
                    DeletedBy       = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    IsActive        = table.Column<bool>(type: "bit", nullable: false),
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectMemberships", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ProjectMemberships_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ProjectMemberships_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ProjectMemberships_ProjectId_UserId",
                table: "ProjectMemberships",
                columns: new[] { "ProjectId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProjectMemberships_UserId",
                table: "ProjectMemberships",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "ProjectMemberships");
            migrationBuilder.DropColumn(name: "SourceX", table: "Edges");
            migrationBuilder.DropColumn(name: "SourceY", table: "Edges");
            migrationBuilder.DropColumn(name: "TargetX", table: "Edges");
            migrationBuilder.DropColumn(name: "TargetY", table: "Edges");
        }
    }
}
